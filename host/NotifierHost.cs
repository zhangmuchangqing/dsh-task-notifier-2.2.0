// dsh-notifier-host — DSH 通知常驻宿主
//
// 设计要点（对应设计稿 V1.2）：
//  - 单容器持有最多 3 张卡片；新卡片自下而上堆叠，超出时最旧淘汰
//  - 同一 key 的通知原地替换并显示 ×N，不新增条目
//  - 分级停留时长、顶部倒计时细线、悬停暂停
//  - 无可信 Profile-窗口绑定时点击不承诺打开/导航（按钮禁用并如实反馈）
//  - 无边框圆角、跟随深/浅色主题、按 DPI 缩放
//  - 与 Node 侧用「目录队列 + key=value 文本」通信，无网络、无第三方库
//  - 空闲 N 分钟自退
//
// 编译目标：.NET Framework 4.x + C# 5
//   csc -target:winexe -out:dsh-notifier-host.exe -r:System.Windows.Forms.dll -r:System.Drawing.dll NotifierHost.cs

using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace DshNotify
{
    // ---------------------------------------------------------------- Win32
    internal static class Native
    {
        public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr p);
        [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
        [DllImport("user32.dll")] public static extern bool FlashWindowEx(ref FLASHWINFO f);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextLengthW(IntPtr h);
        [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
        [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
        [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
        [DllImport("kernel32.dll")] public static extern long GetTickCount64();
        [DllImport("user32.dll", SetLastError = true)] public static extern bool SystemParametersInfo(uint action, uint param, out bool value, uint flags);
        [DllImport("winmm.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool PlaySoundW(string sound, IntPtr module, uint flags);

        // Fail closed when Windows cannot tell us whether client-area animation is enabled.
        public static bool ReducedMotion()
        {
            bool enabled;
            return !SystemParametersInfo(0x1042, 0, out enabled, 0) || !enabled;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT { public int L, T, R, B; }

        [StructLayout(LayoutKind.Sequential)]
        public struct FLASHWINFO
        {
            public int cbSize;
            public IntPtr hwnd;
            public uint dwFlags;
            public uint uCount;
            public uint dwTimeout;
        }

        public const int SW_RESTORE = 9;
        public const int SW_SHOW = 5;
        public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        public static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);
        public const uint SWP_NOMOVE = 0x0002;
        public const uint SWP_NOSIZE = 0x0001;
        public const uint SWP_SHOWWINDOW = 0x0040;
        public const uint FLASHW_ALL = 0x00000003;
        public const uint FLASHW_TIMERNOFG = 0x0000000C;

        /// <summary>单调毫秒时钟（.NET Framework 无 Environment.TickCount64）。</summary>
        public static long Now() { return GetTickCount64(); }
        public static long UtcNow() { return (DateTime.UtcNow.Ticks - 621355968000000000L) / TimeSpan.TicksPerMillisecond; }
    }

    // ------------------------------------------------------------- 主题
    internal static class Theme
    {
        public static bool Dark = true;

        // DSH 0.3.0-rc.2, ui-theme/design-platform.css. Resolve the built-in
        // palettes locally: the native window has no browser CSS context.
        // specific-input-major; label-primary, secondary.
        public static Color Card { get { return Dark ? Color.FromArgb(44, 44, 46) : Color.White; } }
        public static Color Text { get { return Dark ? Color.FromArgb(249, 250, 251) : Color.FromArgb(15, 17, 21); } }
        public static Color Secondary { get { return Dark ? Color.FromArgb(207, 211, 214) : Color.FromArgb(97, 102, 107); } }
        // button-primary-fill == label-primary; foreground, hover, dimmed.
        public static Color OnPrimary { get { return Dark ? Color.FromArgb(15, 17, 21) : Color.White; } }
        public static Color PrimaryHover { get { return Dark ? Color.FromArgb(235, 238, 242) : Color.FromArgb(67, 69, 74); } }
        public static Color Chip { get { return Dark ? Color.FromArgb(67, 69, 74) : Color.FromArgb(235, 238, 242); } }

        // alias-state-{success,error,warn,business}-primary.
        public static Color Severity(string s)
        {
            string v = (s ?? "").ToLowerInvariant();
            if (v == "success") return Color.FromArgb(34, 197, 94);
            if (v == "error") return Dark ? Color.FromArgb(242, 90, 90) : Color.FromArgb(236, 19, 19);
            if (v == "warn") return Color.FromArgb(245, 158, 11);
            return Dark ? Color.FromArgb(122, 170, 255) : Color.FromArgb(65, 118, 230);
        }
    }

    // ------------------------------------------------- key=value 文本读写
    internal static class Kv
    {
        public static Dictionary<string, string> Parse(string text)
        {
            Dictionary<string, string> d = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            if (text == null) return d;
            string[] lines = text.Replace("\r\n", "\n").Split('\n');
            foreach (string raw in lines)
            {
                if (raw.Length == 0) continue;
                int i = raw.IndexOf('=');
                if (i <= 0) continue;
                string k = raw.Substring(0, i).Trim();
                string v = raw.Substring(i + 1);
                d[k] = Unescape(v);
            }
            return d;
        }

        public static string Get(Dictionary<string, string> d, string key, string fallback)
        {
            string v;
            if (d.TryGetValue(key, out v) && v != null) return v;
            return fallback;
        }

        public static int GetInt(Dictionary<string, string> d, string key, int fallback)
        {
            string v;
            if (!d.TryGetValue(key, out v) || v == null) return fallback;
            int n;
            return int.TryParse(v, out n) ? n : fallback;
        }

        public static bool GetBool(Dictionary<string, string> d, string key, bool fallback)
        {
            string v;
            if (!d.TryGetValue(key, out v) || v == null) return fallback;
            return v == "1" || string.Equals(v, "true", StringComparison.OrdinalIgnoreCase);
        }

        public static string Escape(string s)
        {
            if (s == null) return "";
            return s.Replace("\\", "\\\\").Replace("\r", "").Replace("\n", "\\n");
        }

        private static string Unescape(string s)
        {
            if (s == null) return "";
            StringBuilder sb = new StringBuilder(s.Length);
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                if (c == '\\' && i + 1 < s.Length)
                {
                    char n = s[i + 1];
                    if (n == 'n') { sb.Append('\n'); i++; continue; }
                    if (n == '\\') { sb.Append('\\'); i++; continue; }
                }
                sb.Append(c);
            }
            return sb.ToString();
        }

        public static void WriteAtomic(string path, string text)
        {
            string tmp = path + ".tmp-" + Guid.NewGuid().ToString("N");
            try
            {
                File.WriteAllText(tmp, text, new UTF8Encoding(false));
                if (File.Exists(path)) File.Replace(tmp, path, null);
                else File.Move(tmp, path);
            }
            finally { if (File.Exists(tmp)) File.Delete(tmp); }
        }
    }

    // --------------------------------------------------------------- 配置
    internal sealed class HostConfig
    {
        public int Width = 380;
        public string ThemeMode = "auto";
        public bool SoundEnabled = true;
        public bool Enabled = true;
        public int IdleMinutes = 10;
        public int StackLimit = 3;
        public bool PauseOnHover = true;
        public bool ClickToOpen = true;
        public bool Borderless = true;
        public bool NavigationSupported;
        public double Opacity = 0.97;
        public string Position = "bottom-right";

        public static HostConfig Load(string path)
        {
            HostConfig c = new HostConfig();
            try
            {
                if (!File.Exists(path)) return c;
                Dictionary<string, string> d = Kv.Parse(File.ReadAllText(path, Encoding.UTF8));
                c.Width = Kv.GetInt(d, "width", 380);
                c.ThemeMode = Kv.Get(d, "theme", "auto");
                c.SoundEnabled = Kv.GetBool(d, "sound", true);
                c.Enabled = Kv.GetBool(d, "enabled", true);
                c.IdleMinutes = Kv.GetInt(d, "idleMinutes", 10);
                c.StackLimit = Math.Max(1, Math.Min(5, Kv.GetInt(d, "stackLimit", 3)));
                c.PauseOnHover = Kv.GetBool(d, "pauseOnHover", true);
                c.ClickToOpen = Kv.GetBool(d, "clickToOpen", true);
                c.Borderless = Kv.GetBool(d, "borderless", true);
                c.NavigationSupported = Kv.GetBool(d, "navigationSupported", false);
                c.Position = Kv.Get(d, "position", "bottom-right");
                double opacity;
                if (double.TryParse(Kv.Get(d, "opacity", "0.97"), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out opacity))
                    c.Opacity = Math.Max(0.8, Math.Min(1, opacity));
                string pn = Kv.Get(d, "processName", "");
                if (pn.Length > 0) DshWindow.ProcessName = pn;
                DshWindow.TargetPid = Kv.GetInt(d, "targetPid", 0);
            }
            catch { }
            if (c.Width < 280) c.Width = 280;
            if (c.Width > 560) c.Width = 560;
            if (c.IdleMinutes < 1) c.IdleMinutes = 1;
            return c;
        }
    }

    // --------------------------------------------------------------- 卡片
    internal sealed class Card : Panel
    {
        public string Id;
        public string Key;
        public string SessionId;
        public string TaskId;
        public int Count = 1;
        public int DurationMs;
        public string SoundFile;
        public bool Hovering;
        public bool Paused;
        public int RemainingMs;

        private long deadline;
        private bool acknowledged;
        private bool acknowledgementPending;
        private string pendingAction = "";
        private long actionDeadline;
        private long actionStopTick;
        private string pendingAttempt = "";
        public string PendingAttempt { get { return pendingAttempt; } }
        public long ActionDeadline { get { return actionDeadline; } }
        private bool muted;
        private string feedback = "";
        public string PendingAction { get { return pendingAction; } }
        public bool OpenEnabled { get { return openBtn.Enabled; } }
        public bool MuteEnabled { get { return muteBtn.Enabled; } }
        public string Feedback { get { return feedback; } }
        public NotifyMessage Message;
        private readonly Host host;
        private Label titleLabel;
        private Label detailLabel;
        private Label metaLabel;
        private Label badgeLabel;
        private Button openBtn;
        private Label openHint;
        private Button muteBtn;
        private Button closeBtn;

        public Card(Host host, NotifyMessage m, int width)
        {
            this.host = host;
            Message = m;
            Id = m.Id;
            Key = m.Key.Length > 0 ? m.Key : m.Id;
            SessionId = m.SessionId;
            TaskId = m.TaskId;
            DurationMs = m.DurationMs;
            SoundFile = m.SoundFile;
            RemainingMs = m.DurationMs;
            deadline = m.DurationMs > 0 ? Native.Now() + m.DurationMs : long.MaxValue;

            double s = host.UiScale;
            BackColor = Theme.Card;
            DoubleBuffered = true;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
            closeBtn = GhostButton(s);
            closeBtn.AccessibleName = "关闭通知";
            closeBtn.Click += delegate { host.Dismiss(this); };
            Controls.Add(closeBtn);

            // The sender prefixes the title with a glyph. Draw one scaled icon instead.
            string title = m.Title;
            if (title.StartsWith("✓ ") || title.StartsWith("! ") || title.StartsWith("? ")) title = title.Substring(2);
            titleLabel = CardLabel(title, 14, FontStyle.Bold);
            badgeLabel = CardLabel("", 12, FontStyle.Regular);
            badgeLabel.Visible = false;
            if (m.Detail.Length > 0) detailLabel = CardLabel(m.Detail, 14, FontStyle.Regular);
            metaLabel = CardLabel(m.Meta, 12, FontStyle.Regular);

            openBtn = ActionButton("打开 DSH", s);
            openBtn.Enabled = host.OpenAvailable;
            openBtn.Click += delegate { if (host.OpenAvailable) host.RaiseOpen(this); };
            Controls.Add(openBtn);
            openHint = CardLabel("请在 DSH 通知历史中打开会话", 12, FontStyle.Regular);

            muteBtn = ActionButton("静音", s);
            muteBtn.Enabled = SessionId.Length > 0;
            muteBtn.Click += delegate { host.RaiseMute(this); };
            Controls.Add(muteBtn);

            openBtn.Size = new Size((int)(90 * s), (int)(28 * s));
            muteBtn.Size = new Size((int)(76 * s), (int)(28 * s));
            foreach (Button button in new[] { openBtn, muteBtn })
            {
                using (GraphicsPath path = Rounded(button.ClientRectangle, (int)(6 * s))) button.Region = new Region(path);
            }
            WireHover(this);
            ApplyConfiguration(width);
        }

        private Label CardLabel(string text, float size, FontStyle style)
        {
            Label label = new Label();
            label.Font = new Font("Microsoft YaHei UI", size * (float)host.UiScale, style, GraphicsUnit.Pixel);
            label.AutoEllipsis = true;
            label.UseMnemonic = false;
            label.TextAlign = ContentAlignment.MiddleLeft;
            label.Text = text;
            Controls.Add(label);
            return label;
        }

        // Apply live settings without recreating controls, timers or paint acknowledgements.
        public void ApplyConfiguration(int width)
        {
            double s = host.UiScale;
            int left = (int)(20 * s), inner = Math.Max(40, width - 2 * left);
            Width = width;
            BackColor = Theme.Card;
            closeBtn.Location = new Point(width - (int)(27 * s), (int)(7 * s));
            closeBtn.BackColor = Theme.Card;
            closeBtn.ForeColor = Theme.Secondary;
            closeBtn.FlatAppearance.MouseOverBackColor = Theme.Chip;
            badgeLabel.ForeColor = Theme.Secondary;
            badgeLabel.SetBounds(closeBtn.Left - (int)(48 * s), (int)(16 * s), (int)(44 * s), (int)(22 * s));
            int titleX = (int)(40 * s);
            titleLabel.ForeColor = Theme.Text;
            titleLabel.SetBounds(titleX, (int)(16 * s), Math.Max(1, badgeLabel.Left - titleX), (int)(22 * s));
            int y = (int)(44 * s);
            if (detailLabel != null)
            {
                Size measured = TextRenderer.MeasureText(Message.Detail, detailLabel.Font, new Size(inner, 1000), TextFormatFlags.WordBreak | TextFormatFlags.TextBoxControl | TextFormatFlags.NoPrefix);
                detailLabel.Size = new Size(inner, Math.Min(measured.Height + (int)(4 * s), (int)(72 * s)));
                detailLabel.Location = new Point(left, y); detailLabel.ForeColor = Theme.Secondary;
                y += detailLabel.Height + (int)(8 * s);
            }
            metaLabel.SetBounds(left, y, inner, (int)(20 * s));
            metaLabel.ForeColor = feedback.Length == 0 ? Theme.Secondary : Theme.Text;
            metaLabel.Text = feedback.Length == 0 ? Message.Meta : feedback;
            y += (int)(30 * s);
            int right = width - left;
            openBtn.Location = new Point(right - openBtn.Width, y);
            muteBtn.Location = new Point(openBtn.Left - (int)(8 * s) - muteBtn.Width, y);
            muteBtn.BackColor = Theme.Chip; muteBtn.ForeColor = Theme.Text;
            openBtn.Text = pendingAction == "open" ? "正在打开…" : host.NavigationSupported && SessionId.Length > 0 ? "查看会话" : "打开 DSH";
            muteBtn.Text = pendingAction == "mute" ? "保存中…" : muted ? "已静音" : "静音";
            openBtn.Visible = host.OpenAvailable;
            openBtn.Enabled = host.OpenAvailable && pendingAction.Length == 0;
            muteBtn.Enabled = !muted && SessionId.Length > 0 && pendingAction.Length == 0;
            openHint.Visible = host.ClickToOpen && !host.OpenAvailable && SessionId.Length > 0;
            openHint.ForeColor = Theme.Secondary;
            openHint.SetBounds(left, y, inner, (int)(20 * s));
            if (host.ClickToOpen && !host.OpenAvailable && SessionId.Length > 0) y += (int)(24 * s);
            openBtn.Top = muteBtn.Top = y;
            if (!host.OpenAvailable) muteBtn.Left = right - muteBtn.Width;
            Cursor = host.OpenAvailable ? Cursors.Hand : Cursors.Default;
            Height = y + openBtn.Height + (int)(13 * s);
            openBtn.BackColor = openBtn.Enabled ? Theme.Text : Theme.Chip;
            openBtn.ForeColor = Theme.OnPrimary;
            openBtn.FlatAppearance.MouseOverBackColor = Theme.PrimaryHover;
            SetHover(ClientRectangle.Contains(PointToClient(Cursor.Position)));
            ApplyRegion(); Invalidate(true);
        }

        public bool BeginAction(string action)
        {
            if (pendingAction.Length > 0) return false;
            pendingAction = action;
            pendingAttempt = Guid.NewGuid().ToString("N");
            actionDeadline = Native.UtcNow() + 10000;
            actionStopTick = Native.Now() + 10000;
            feedback = "";
            ApplyConfiguration(Width);
            return true;
        }

        public bool IsPending(string action, string attempt, long deadlineUtc)
        {
            return pendingAction == action && pendingAttempt == attempt && actionDeadline == deadlineUtc
                && Native.UtcNow() < actionDeadline && Native.Now() < actionStopTick;
        }

        public bool FinishAction(string action, string attempt, bool ok, string reason)
        {
            if (pendingAction != action || pendingAttempt != attempt || pendingAttempt.Length == 0) return false;
            pendingAction = "";
            pendingAttempt = "";
            if (!ok && DurationMs > 0) RemainingMs = Math.Max(8000, RemainingMs);
            if (ok && action == "mute") muted = true;
            feedback = ok ? (action == "mute" ? "此会话已静音" : "") : (action == "mute" ? "静音失败，可重试" : "打开失败，可重试");
            if (!ok && !string.IsNullOrEmpty(reason)) feedback += " · " + reason.Substring(0, Math.Min(120, reason.Length)).Replace('\n', ' ');
            ApplyConfiguration(Width);
            return true;
        }

        private void ApplyRegion()
        {
            using (GraphicsPath p = Rounded(new Rectangle(0, 0, Width, Height), (int)(16 * host.UiScale)))
            {
                Region old = Region;
                Region = new Region(p);
                if (old != null) old.Dispose();
            }
        }

        public static GraphicsPath Rounded(Rectangle r, int radius)
        {
            int d = radius * 2;
            GraphicsPath p = new GraphicsPath();
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }

        private Button GhostButton(double s)
        {
            Button b = new Button();
            b.Paint += delegate(object sender, PaintEventArgs e)
            {
                e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
                using (Pen pen = new Pen(b.ForeColor, (float)(1.4 * s)))
                {
                    float a = (float)(6 * s), z = (float)(14 * s);
                    e.Graphics.DrawLine(pen, a, a, z, z);
                    e.Graphics.DrawLine(pen, a, z, z, a);
                }
            };
            b.FlatStyle = FlatStyle.Flat;
            b.Size = new Size((int)(20 * s), (int)(20 * s));
            b.ForeColor = Theme.Secondary;
            b.BackColor = Theme.Card;
            b.TabStop = false;
            b.Cursor = Cursors.Hand;
            b.FlatAppearance.BorderSize = 0;
            return b;
        }

        private Button ActionButton(string text, double s)
        {
            Button b = new Button();
            b.Text = text;
            b.FlatStyle = FlatStyle.Flat;
            b.Font = new Font("Microsoft YaHei UI", 12f * (float)s, FontStyle.Regular, GraphicsUnit.Pixel);
            b.ForeColor = Theme.Text;
            b.BackColor = Theme.Chip;
            b.TabStop = false;
            b.Cursor = Cursors.Hand;
            b.FlatAppearance.BorderSize = 0;
            return b;
        }

        /// <summary>除按钮外，卡片任意位置可点，等同于「查看会话」。</summary>
        private void WireHover(Control root)
        {
            foreach (Control c in root.Controls)
            {
                c.MouseEnter += delegate { SetHover(true); };
                c.MouseLeave += delegate { CheckLeave(); };
                if (c is Button) continue;
 c.Click += delegate { if (host.OpenAvailable) host.RaiseOpen(this); };
                if (c.HasChildren) WireHover(c);
            }
            MouseEnter += delegate { SetHover(true); };
            MouseLeave += delegate { CheckLeave(); };
 Click += delegate { if (host.OpenAvailable) host.RaiseOpen(this); };
 Cursor = host.OpenAvailable ? Cursors.Hand : Cursors.Default;
        }

        private void CheckLeave()
        {
            Point p = PointToClient(Cursor.Position);
            if (!ClientRectangle.Contains(p)) SetHover(false);
        }

        private void SetHover(bool on)
        {
            Hovering = on;
            bool pause = (host.PauseOnHover && on) || pendingAction.Length > 0;
            if (Paused == pause) return;
            Paused = pause;
            if (pause)
            {
                if (DurationMs > 0) RemainingMs = (int)Math.Max(0, deadline - Native.Now());
                deadline = long.MaxValue;
            }
            else if (DurationMs > 0) deadline = Native.Now() + RemainingMs;
        }

        public void SetCount(int n)
        {
            Count = n;
            badgeLabel.Text = "×" + n;
            badgeLabel.Visible = n > 1;
        }

        public void Tick()
        {
            if (pendingAction.Length > 0 && (Native.Now() >= actionStopTick || Native.UtcNow() >= actionDeadline)) host.ExpireAction(this);
            SetHover(ClientRectangle.Contains(PointToClient(Cursor.Position)));
            if (DurationMs <= 0 || Paused) return;
            long left = deadline - Native.Now();
            if (left <= 0) { host.Dismiss(this, "timeout"); return; }
            RemainingMs = (int)left;
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            if (!acknowledged && !acknowledgementPending && Visible && host.Visible)
            {
                acknowledgementPending = true;
                BeginInvoke((MethodInvoker)delegate
                {
                    acknowledgementPending = false;
                    if (!IsDisposed) acknowledged = host.AcknowledgeShown(this);
                });
            }
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            Color color = Theme.Severity(Message.Severity);
            GraphicsState saved = g.Save();
            float scale = (float)host.UiScale;
            g.ScaleTransform(scale, scale);
            g.TranslateTransform(20, 19);
            using (Pen pen = new Pen(color, 1.6f))
            {
                pen.StartCap = pen.EndCap = LineCap.Round;
                pen.LineJoin = LineJoin.Round;
                if (Message.Severity == "warn")
                {
                    g.DrawPolygon(pen, new[] { new Point(8, 1), new Point(15, 14), new Point(1, 14) });
                    g.DrawLine(pen, 8, 6, 8, 9);
                    g.DrawLine(pen, 8, 11.5f, 8, 11.6f);
                }
                else
                {
                    g.DrawEllipse(pen, 1, 1, 14, 14);
                    if (Message.Severity == "success") g.DrawLines(pen, new[] { new Point(5, 8), new Point(7, 10), new Point(11, 6) });
                    else if (Message.Severity == "error") { g.DrawLine(pen, 6, 6, 10, 10); g.DrawLine(pen, 6, 10, 10, 6); }
                    else { g.DrawLine(pen, 8, 5, 8, 5.1f); g.DrawLine(pen, 8, 8, 8, 11); }
                }
            }
            g.Restore(saved);
            if (DurationMs <= 0) return;
            double frac = Math.Max(0.0, Math.Min(1.0, (double)RemainingMs / DurationMs));
            using (SolidBrush brush = new SolidBrush(color))
                g.FillRectangle(brush, 20 * scale, Height - 6 * scale, (float)((Width - 40 * scale) * frac), 2 * scale);
        }
    }

    // ------------------------------------------------------------- 消息体
    internal sealed class NotifyMessage
    {
        public string Id = "";
        public string Key = "";
        public string Severity = "info";
        public string Title = "";
        public string Detail = "";
        public string Meta = "";
        public int DurationMs;
        public string SoundFile = "";
        public string SystemSound = "";
        public string Instance = "";
        public long Deadline;
        public string TriggerMode = "background";
        public bool IsTest;
        public bool RespectQuiet = true;
        public bool QuietWhenFocused = true;
        public string SessionId = "";
        public string TaskId = "";

        public static NotifyMessage FromKv(Dictionary<string, string> d)
        {
            NotifyMessage m = new NotifyMessage();
            m.Id = Kv.Get(d, "id", "");
            if (!System.Text.RegularExpressions.Regex.IsMatch(m.Id, "^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")) throw new FormatException("Invalid notification id");
            m.Key = Kv.Get(d, "key", m.Id);
            m.Severity = Kv.Get(d, "severity", "info");
            m.Title = Kv.Get(d, "title", "DSH");
            if (m.Title.Length > 300) throw new FormatException("Title too long");
            m.Detail = Kv.Get(d, "detail", "");
            if (m.Detail.Length > 4000) throw new FormatException("Detail too long");
            m.Meta = Kv.Get(d, "meta", "");
            m.DurationMs = Math.Max(0, Math.Min(120000, Kv.GetInt(d, "durationMs", 25000)));
            m.SoundFile = Kv.Get(d, "soundFile", "");
            m.SystemSound = Kv.Get(d, "systemSound", "");
            m.Instance = Kv.Get(d, "instance", "");
            if (!long.TryParse(Kv.Get(d, "deadline", ""), out m.Deadline)) throw new FormatException("Missing notification deadline");
            m.TriggerMode = Kv.Get(d, "triggerMode", "background");
            m.IsTest = Kv.GetBool(d, "isTest", false);
            m.RespectQuiet = Kv.GetBool(d, "respectQuiet", true);
            m.QuietWhenFocused = Kv.GetBool(d, "quietWhenFocused", true);
            m.SessionId = Kv.Get(d, "sessionId", "");
            m.TaskId = Kv.Get(d, "taskId", "");
            return m;
        }
    }

    // --------------------------------------------------------------- 宿主
    internal sealed class Host : Form
    {
        private const int Gap = 8;

        private readonly string queueDir;
        private readonly string ctrlDir;
        private readonly string eventDir;
        private readonly string configPath;
        private readonly string statePath;
        private readonly PipeControl controlPipe;
        private readonly List<Card> cards = new List<Card>();
        private readonly Dictionary<string, DshWindow.FocusOperation> focusOperations = new Dictionary<string, DshWindow.FocusOperation>();
        // A resend can recover a missing applied ACK without re-applying the result.
        private readonly Dictionary<string, ActionPacket> appliedActions = new Dictionary<string, ActionPacket>();
        // Outcomes already applied to the UI whose journal write failed. Retried on tick so
        // the visible result and the recorded fact cannot drift apart silently.
        private readonly Dictionary<string, ActionPacket> unemitted = new Dictionary<string, ActionPacket>();
        private sealed class ActionPacket
        {
            public string Id, SessionId, TaskId, Action, Attempt, Stage, Reason;
            public long Deadline, AppliedAt;
            public bool Ok;
        }
        private readonly Panel cardSurface = new Panel();
        private readonly Button clearAll = new Button();


        private bool reducedMotion;
        private DateTime configStamp;
        private long soundStarts;
        private readonly System.Windows.Forms.Timer tickTimer = new System.Windows.Forms.Timer();
        private readonly System.Windows.Forms.Timer pollTimer = new System.Windows.Forms.Timer();
        private readonly System.Windows.Forms.Timer stateTimer = new System.Windows.Forms.Timer();
        private HostConfig config;
        private readonly string instance = Guid.NewGuid().ToString("N");
        private long lastActive;
        private long pumpCount;
        private long stateCount;
        private long lastStateMs;
        private long maxStateMs;
        private long lastPumpMs;
        private long maxPumpMs;
        private long nextMaintenance;
        private string maintenanceFault = "";
        public double UiScale = 1.0;

        public Host(string root)
        {
            queueDir = Path.Combine(root, "queue");
            ctrlDir = Path.Combine(root, "ctrl");
            eventDir = Path.Combine(root, "events");
            configPath = Path.Combine(root, "config.kv");
            statePath = Path.Combine(root, "state.kv");
            Directory.CreateDirectory(queueDir);
            Directory.CreateDirectory(ctrlDir);
            Directory.CreateDirectory(eventDir);
            Directory.CreateDirectory(Path.Combine(root, "receipts"));
            Directory.CreateDirectory(Path.Combine(root, "rejected"));

            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            TopMost = true;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.Fuchsia;
            TransparencyKey = Color.Fuchsia;
            Width = 380;
            Height = 1;
            DoubleBuffered = true;

            AutoScaleMode = AutoScaleMode.None;
            config = HostConfig.Load(configPath);
            configStamp = File.Exists(configPath) ? File.GetLastWriteTimeUtc(configPath) : DateTime.MinValue;
            Theme.Dark = ResolveDark();
            reducedMotion = Native.ReducedMotion();
            Text = "DSH 通知"; MaximizeBox = false; MinimizeBox = false;
            cardSurface.AutoScroll = true;
            cardSurface.BackColor = Color.Fuchsia;
            Controls.Add(cardSurface);
            clearAll.Text = "全部清除"; clearAll.FlatStyle = FlatStyle.Flat;
            clearAll.FlatAppearance.BorderSize = 0; clearAll.TabStop = false;
            clearAll.Click += delegate { ClearCards(); };
            Controls.Add(clearAll);
            // DPI is read from the system metric, never from CreateGraphics() before a
            // handle exists: forcing a device context here can spin on a layered form.
            UiScale = DshWindow.UiScale();
            Width = (int)(config.Width * UiScale);
            ApplyWindowConfiguration();
            PlaceEmpty();

            tickTimer.Interval = 100;
            tickTimer.Tick += delegate { TickAll(); };
            tickTimer.Start();

            pollTimer.Interval = 80;
            pollTimer.Tick += delegate { Pump(); };
            pollTimer.Start();

            // 定期刷新状态文件：Node 侧靠它读取「DSH 是否前台 / 是否隐藏到托盘」
            stateTimer.Interval = 600;
            stateTimer.Tick += delegate { WriteState(); };
            stateTimer.Start();

            lastActive = Native.Now();
            WriteState();

            // Protocol 4 control plane. The server authenticates the connecting process
            // (SID + ancestry) before accepting a frame, so a same-user writer can no
            // longer forge an exit or an action result.
            controlPipe = new PipeControl(root, instance);
            Program.HostInstanceForPipe = instance;
            controlPipe.Start();
        }

        public string RootDir { get { return Path.GetDirectoryName(queueDir); } }

        public bool PauseOnHover { get { return config.PauseOnHover; } }
 public bool ClickToOpen { get { return config.ClickToOpen; } }
 /// <summary>Open requires a trusted Profile-window binding; without one the
 /// affordance is disabled instead of promising an action that cannot run.</summary>
 public bool OpenAvailable { get { return ClickToOpen && DshWindow.CanAuthorizeDangerousAction(); } }
        public bool NavigationSupported { get { return config.NavigationSupported; } }
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override void SetVisibleCore(bool value) { base.SetVisibleCore(value && cards.Count > 0); }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= 0x08000000; // WS_EX_NOACTIVATE
                cp.ExStyle |= 0x00000080; // WS_EX_TOOLWINDOW
                return cp;
            }
        }

        private bool ResolveDark()
        {
            if (string.Equals(config.ThemeMode, "dark", StringComparison.OrdinalIgnoreCase)) return true;
            if (string.Equals(config.ThemeMode, "light", StringComparison.OrdinalIgnoreCase)) return false;
            try
            {
                using (Microsoft.Win32.RegistryKey k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(
                    "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"))
                {
                    if (k != null)
                    {
                        object v = k.GetValue("AppsUseLightTheme");
                        if (v is int) return ((int)v) == 0;
                    }
                }
            }
            catch { }
            return true;
        }

        private int CardWidth
        {
            get
            {
                Rectangle area = Screen.PrimaryScreen.WorkingArea;
                int frame = Width - ClientSize.Width;
                return Math.Max(80, Math.Min((int)(config.Width * UiScale), area.Width - frame - (int)(40 * UiScale)));
            }
        }

        private void ApplyWindowConfiguration()
        {
            FormBorderStyle wanted = config.Borderless ? FormBorderStyle.None : FormBorderStyle.FixedSingle;
            if (FormBorderStyle != wanted) FormBorderStyle = wanted;
            clearAll.BackColor = Theme.Chip; clearAll.ForeColor = Theme.Text;
            Opacity = config.Opacity;
            reducedMotion = Native.ReducedMotion();
        }

        private void ReloadConfiguration(bool force)
        {
            DateTime stamp = File.Exists(configPath) ? File.GetLastWriteTimeUtc(configPath) : DateTime.MinValue;
            if (!force && stamp == configStamp && Theme.Dark == ResolveDark()) return;
            configStamp = stamp;
            config = HostConfig.Load(configPath); Theme.Dark = ResolveDark();
            ApplyWindowConfiguration();
            // A lower limit does not discard persistent confirmation cards.
            while (cards.Count > config.StackLimit)
            {
                Card disposable = cards.FirstOrDefault(delegate(Card c) { return c.DurationMs > 0 && c.PendingAction.Length == 0; });
                if (disposable == null) break;
                RemoveCard(disposable, "capacity");
            }
            foreach (Card c in cards) c.ApplyConfiguration(CardWidth);
            Relayout();
        }

        private void PlaceEmpty()
        {
            Rectangle area = Screen.PrimaryScreen.WorkingArea;
            int margin = (int)(20 * UiScale);
            int x = config.Position.EndsWith("left") ? area.Left + margin : area.Right - Width - margin;
            int y = config.Position.StartsWith("top") ? area.Top + margin : area.Bottom - Height - margin;
            Location = new Point(Math.Max(area.Left, Math.Min(x, area.Right - Width)), Math.Max(area.Top, Math.Min(y, area.Bottom - Height)));
        }

        private void Relayout()
        {
            if (cards.Count == 0)
            {
                Hide(); clearAll.Visible = false; ClientSize = new Size(CardWidth, 1);
                PlaceEmpty(); return;
            }
            Rectangle area = Screen.PrimaryScreen.WorkingArea;
            int header = cards.Count > 1 ? (int)(30 * UiScale) : 0;
            int maxHeight = Math.Max(1, area.Height - (Height - ClientSize.Height) - (int)(40 * UiScale));
            int width = CardWidth;
            foreach (Card c in cards) c.ApplyConfiguration(width);
            int total = cards.Sum(delegate(Card c) { return c.Height; }) + Gap * (cards.Count - 1);
            bool scroll = total + header > maxHeight;
            if (scroll)
            {
                width -= SystemInformation.VerticalScrollBarWidth;
                foreach (Card c in cards) c.ApplyConfiguration(width);
                total = cards.Sum(delegate(Card c) { return c.Height; }) + Gap * (cards.Count - 1);
            }
            ClientSize = new Size(CardWidth, Math.Min(total + header, maxHeight));
            clearAll.Visible = header > 0;
            clearAll.Bounds = new Rectangle(0, 0, ClientSize.Width, header);
            cardSurface.Bounds = new Rectangle(0, header, ClientSize.Width, ClientSize.Height - header);
            cardSurface.AutoScrollMinSize = new Size(0, total);
            int y = cardSurface.AutoScrollPosition.Y;
            foreach (Card c in cards) { c.Location = new Point(0, y); y += c.Height + Gap; }
            PlaceEmpty();
        }

        private void RemoveCard(Card card, string reason)
        {
            if (!cards.Remove(card)) return;
            CancelFocus(card);
            WriteEvent("closed", card.Id, card.SessionId, card.TaskId, null, reason);
            cardSurface.Controls.Remove(card); card.Dispose();
        }

        private void ClearCards()
        {
            foreach (Card c in cards.ToList()) RemoveCard(c, "clear");
            Relayout(); lastActive = Native.Now(); WriteState();
        }

        public void Add(NotifyMessage m)
        {
            lastActive = Native.Now();
            ReloadConfiguration(false);
            string refusal = RenderRefusal(m);
            if (refusal != "") { WriteReceipt(m.Id, "suppressed", refusal); return; }

            Card existing = cards.FirstOrDefault(delegate(Card c) { return c.Key == m.Key; });
            int count = existing == null ? 1 : existing.Count + 1;
            while (existing == null && cards.Count >= config.StackLimit)
            {
                Card disposable = cards.FirstOrDefault(delegate(Card c) { return c.DurationMs > 0 && c.PendingAction.Length == 0; });
                if (disposable == null) { WriteReceipt(m.Id, "suppressed", "stack-full-sticky"); return; }
                RemoveCard(disposable, "capacity");
            }
            if (existing != null) RemoveCard(existing, "replaced");
            Card card = new Card(this, m, CardWidth);
            card.SetCount(count); cards.Add(card); cardSurface.Controls.Add(card);
            bool entering = !Visible;
            Relayout();
            if (entering) Show();
            card.Visible = true;
            cardSurface.ScrollControlIntoView(card);
            WriteState();
            string soundReason;
            TryPlaySound(m.SoundFile, m.SystemSound, false, m.IsTest, m.QuietWhenFocused, m.RespectQuiet, m.Instance, m.Deadline, out soundReason);
        }

        public void Dismiss(Card card, string reason = "dismissed")
        {
            if (!cards.Contains(card)) return;
            RemoveCard(card, reason);
            Relayout();
            lastActive = Native.Now();
            if (cards.Count == 0)
            {
                Hide();
                Height = 1;
                PlaceEmpty();
            }
            WriteState();
        }

        private static ActionPacket ReadAttempt(Card card)
        {
            return new ActionPacket { Id=card.Id, SessionId=card.SessionId, TaskId=card.TaskId,
                Action=card.PendingAction, Attempt=card.PendingAttempt, Deadline=card.ActionDeadline, Stage="", Reason="" };
        }

        private void CancelFocus(Card card)
        {
            DshWindow.FocusOperation operation;
            if (focusOperations.TryGetValue(card.Id, out operation))
            {
                focusOperations.Remove(card.Id);
                operation.Cancel();
            }
        }

        public void ExpireAction(Card card)
        {
            ActionPacket attempt = ReadAttempt(card);
            if (!card.FinishAction(attempt.Action, attempt.Attempt, false, "响应超时")) return;
            CancelFocus(card);
            attempt.Reason = "timeout";
            WriteEvent("action-expired", card.Id, card.SessionId, card.TaskId, attempt);
            WriteState();
        }

        public void RaiseOpen(Card card)
        {
            if (!ClickToOpen || !cards.Contains(card) || !card.BeginAction("open")) return;
            ActionPacket attempt = ReadAttempt(card);
            if (!DshWindow.CanAuthorizeDangerousAction())
            {
                attempt.Reason = "window-binding-untrusted";
                card.FinishAction("open", attempt.Attempt, false, "无法验证目标窗口归属");
                WriteEvent("open-failed", card.Id, card.SessionId, card.TaskId, attempt);
                WriteError("focus: window-binding-untrusted");
                return;
            }
            try
            {
                DshWindow.FocusOperation operation = DshWindow.FocusAsync(delegate(bool focused, string reason)
                {
                    focusOperations.Remove(card.Id);
                    if (stopping || !cards.Contains(card) || !card.IsPending(attempt.Action, attempt.Attempt, attempt.Deadline)) return;
                    if (!focused)
                    {
                        attempt.Reason = reason;
                        card.FinishAction("open", attempt.Attempt, false, "无法前置目标窗口");
                        WriteEvent("open-failed", card.Id, card.SessionId, card.TaskId, attempt);
                        WriteError("focus: " + reason);
                    }
                    else if (NavigationSupported && card.SessionId.Length > 0)
                    {
                        if (!WriteEvent("open-request", card.Id, card.SessionId, card.TaskId, attempt))
                            card.FinishAction("open", attempt.Attempt, false, "无法提交会话导航");
                    }
                    else
                    {
                        attempt.Ok = true; attempt.Stage = "app-woken"; attempt.AppliedAt = Native.UtcNow();
                        card.FinishAction("open", attempt.Attempt, true, "");
                        WriteEvent("action-applied", card.Id, card.SessionId, card.TaskId, attempt);
                        Dismiss(card, "opened");
                    }
                });
                if (!operation.IsCompleted) focusOperations[card.Id] = operation;
            }
            catch (Exception ex)
            {
                card.FinishAction("open", attempt.Attempt, false, "无法前置目标窗口");
                WriteError("focus: " + ex.GetType().Name);
            }
        }

        public void RaiseMute(Card card)
        {
            if (!cards.Contains(card) || card.SessionId.Length == 0 || !card.BeginAction("mute")) return;
            ActionPacket attempt = ReadAttempt(card);
            if (!WriteEvent("mute-request", card.Id, card.SessionId, card.TaskId, attempt))
                card.FinishAction("mute", attempt.Attempt, false, "无法提交静音请求");
        }

        private void ActionResult(Dictionary<string, string> d)
        {
            string id = Kv.Get(d, "id", ""), action = Kv.Get(d, "action", ""), attempt = Kv.Get(d, "attemptId", "");
            string value = Kv.Get(d, "ok", ""), stage = Kv.Get(d, "stage", ""), reason = Kv.Get(d, "reason", "");
            long deadlineUtc;
            if ((action != "open" && action != "mute") || (value != "0" && value != "1")
                || !System.Text.RegularExpressions.Regex.IsMatch(attempt, "^[a-f0-9]{32}$")
                || !long.TryParse(Kv.Get(d, "deadline", ""), out deadlineUtc) || deadlineUtc <= Native.UtcNow()
                || reason.Length > 80) return;
            bool ok = value == "1";
            if (stage != (ok ? (action == "mute" ? "mute-committed" : "navigation-submitted") : "")) return;
            ActionPacket prior;
            if (appliedActions.TryGetValue(attempt, out prior))
            {
                if (prior.Id == id && prior.Action == action && prior.Deadline == deadlineUtc && prior.Ok == ok && prior.Stage == stage && prior.Reason == reason)
                {
                    if (!WriteEvent("action-applied", prior.Id, prior.SessionId, prior.TaskId, prior) && unemitted.Count < 64) unemitted[attempt] = prior;
                    else unemitted.Remove(attempt);
                }
                return;
            }
            Card card = cards.FirstOrDefault(delegate(Card c) { return c.Id == id; });
            if (card == null || !card.IsPending(action, attempt, deadlineUtc)) return;
            ActionPacket packet = ReadAttempt(card);
            long appliedAt = Native.UtcNow();
            if (appliedAt >= deadlineUtc || !card.FinishAction(action, attempt, ok, reason)) return;
            packet.Ok = ok; packet.Stage = stage; packet.Reason = reason; packet.AppliedAt = appliedAt;
            if (appliedActions.Count < 128) appliedActions[attempt] = packet;
            bool recorded = WriteEvent("action-applied", card.Id, card.SessionId, card.TaskId, packet);
            if (!recorded && unemitted.Count < 64) unemitted[attempt] = packet;
            // Keeping the card when the journal write failed means the user never sees a
            // success that history cannot corroborate; the tick retries the write.
            if (action == "open" && ok) { if (recorded) Dismiss(card, "opened"); else WriteState(); }
            else WriteState();
        }

        public bool AcknowledgeShown(Card card)
        {
            if (card.IsDisposed || !cards.Contains(card) || !card.Visible || !Visible || !Native.IsWindowVisible(Handle)) return false;
            if (!card.RectangleToScreen(card.ClientRectangle).IntersectsWith(cardSurface.RectangleToScreen(cardSurface.ClientRectangle))) return false;
            string refusal = RenderRefusal(card.Message);
            if (refusal != "") { WriteReceipt(card.Id, "suppressed", refusal); Dismiss(card, "suppressed"); return true; }
            WriteReceipt(card.Id, "shown", "");
            WriteEvent("shown", card.Id, card.SessionId, card.TaskId);
            return true;
        }

        private string RenderRefusal(NotifyMessage message)
        {
            if (message.Instance != instance) return "host-instance-changed";
            if (message.Deadline < Native.UtcNow()) return "expired";
            if (message.IsTest) return "";
            if (!config.Enabled) return "disabled";
            // RespectQuiet belongs to TryPlaySound; display follows trigger mode.
            var state = DshWindow.Sample(true);
            if (message.TriggerMode == "always") return "";
            if (message.TriggerMode == "tray-only") return "tray-state-unavailable";
            if (!state.Known) return "window-state-unavailable";
            return state.Foreground ? "foreground" : "";
        }

        private void WriteReceipt(string id, string type, string reason)
        {
            string receipt = "type=" + type + "\nid=" + Kv.Escape(id) + "\ninstance=" + instance
                + "\npid=" + System.Diagnostics.Process.GetCurrentProcess().Id + (type == "played" ? "\nplayedAt=" : type == "failed" ? "\nfailedAt=" : "\nshownAt=")
                + Native.UtcNow() + "\nreason=" + Kv.Escape(reason) + "\n";
            try { Kv.WriteAtomic(Path.Combine(RootDir, "receipts", id + ".kv"), receipt); }
            catch (Exception ex) { WriteError("receipt: " + ex.Message); }
        }

        private void WriteError(string message)
        {
            try
            {
                string path = Path.Combine(RootDir, "host-error.log");
                string line = DateTime.UtcNow.ToString("o") + " " + DiagnosticCode(message) + Environment.NewLine;
                if (File.Exists(path))
                {
                    FileInfo info = new FileInfo(path);
                    if ((info.Attributes & FileAttributes.ReparsePoint) != 0) { maintenanceFault = "unsafe-log-path"; return; }
                    if (info.Length + Encoding.UTF8.GetByteCount(line) > 262144)
                    {
                        string previous = path + ".previous";
                        if (File.Exists(previous)) File.Delete(previous);
                        File.Move(path, previous);
                    }
                }
                File.AppendAllText(path, line, new UTF8Encoding(false));
            }
            catch (Exception ex) { maintenanceFault = ex.GetType().Name; }
        }

        private static string DiagnosticCode(string message)
        {
            // Retain only explicitly formatted diagnostic categories, never exception text or local paths.
            string[] parts = message.Split(':');
            string category = parts[0].Trim();
            string detail = parts.Length > 1 ? parts[1].Trim() : "";
            var token = new System.Text.RegularExpressions.Regex("^[a-zA-Z0-9_.-]{1,80}$");
            return token.IsMatch(category) ? category + (token.IsMatch(detail) ? ":" + detail : "") : "native-failure";
        }

        private void MaintainStorage()
        {
            long now = Native.Now();
            if (now < nextMaintenance) return;
            nextMaintenance = now + 60000;
            maintenanceFault = "";
            SweepStorage("rejected", 128, 8*1024*1024, TimeSpan.FromDays(7), false);
            SweepStorage("receipts", 1024, 16*1024*1024, TimeSpan.FromHours(1), true);
            SweepStorage("events", 2048, 24*1024*1024, TimeSpan.FromHours(1), true);
        }

        private void SweepStorage(string name, int limit, long byteLimit, TimeSpan maxAge, bool keepRecent)
        {
            try
            {
                string directory = Path.Combine(RootDir,name);
                if ((File.GetAttributes(directory) & FileAttributes.ReparsePoint) != 0) { maintenanceFault = "unsafe-storage-path"; return; }
                var files = new DirectoryInfo(directory).EnumerateFiles("*.kv").Take(8192).ToList();
                long bytes = 0;
                int count = 0;
                DateTime now = DateTime.UtcNow;
                foreach (FileInfo file in files.OrderByDescending(f => f.LastWriteTimeUtc))
                {
                    if ((file.Attributes & FileAttributes.ReparsePoint) != 0) continue;
                    var age = now - file.LastWriteTimeUtc;
                    count++; bytes += file.Length;
                    if (keepRecent && age < TimeSpan.FromSeconds(30)) continue;
                    if (age < maxAge && count <= limit && bytes <= byteLimit) continue;
                    try { file.Delete(); }
                    catch (Exception ex) { maintenanceFault = ex.GetType().Name; }
                }
                if (files.Count >= 8192 && maintenanceFault.Length == 0) maintenanceFault = "storage-scan-limit";
            }
            catch (Exception ex) { maintenanceFault = ex.GetType().Name; }
        }

        private bool SafeSoundFile(string file, out string path)
        {
            path = "";
            try
            {
                // Node must validate/copy assets to this instance's runtime cache first.
                // Do not accept arbitrary absolute paths, UNC paths or reparse-point escapes.
                string cache = Path.GetFullPath(Path.Combine(RootDir, "cache"));
                path = Path.GetFullPath(file);
                if (path.StartsWith("\\\\", StringComparison.Ordinal) || !path.StartsWith(cache + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)
                    || !string.Equals(Path.GetExtension(path), ".wav", StringComparison.OrdinalIgnoreCase)) return false;
                string current = path;
                while (current != null && current.Length >= RootDir.Length)
                {
                    if ((File.GetAttributes(current) & FileAttributes.ReparsePoint) != 0) return false;
                    current = Path.GetDirectoryName(current);
                }
                var info = new FileInfo(path);
                if (!info.Exists || info.Length < 44 || info.Length > 4 * 1024 * 1024) return false;
                using (var stream = File.OpenRead(path))
                {
                    byte[] header = new byte[12];
                    if (stream.Read(header, 0, 12) != 12 || Encoding.ASCII.GetString(header, 0, 4) != "RIFF" || Encoding.ASCII.GetString(header, 8, 4) != "WAVE") return false;
                }
                return true;
            }
            catch { return false; }
        }

        private bool TryPlaySound(string file, string systemSound, bool force, bool isTest, bool quietWhenFocused, bool respectQuiet, string targetInstance, long deadline, out string reason)
        {
            reason = "";
            // A silent selection is never turned into a fallback system beep, even for preview.
            if (systemSound == "silent" || file == "silent" || (string.IsNullOrEmpty(file) && string.IsNullOrEmpty(systemSound))) { reason = "silent"; return false; }
            if (!force && !isTest && !config.Enabled) { reason = "disabled"; return false; }
            if (!force && !config.SoundEnabled) { reason = "sound-disabled"; return false; }
            string source;
            uint flags = 0x0001 | 0x0002; // SND_ASYNC | SND_NODEFAULT (never substitute a beep)
            if (!string.IsNullOrEmpty(systemSound))
            {
                if (systemSound == "success") source = "SystemAsterisk";
                else if (systemSound == "error") source = "SystemHand";
                else if (systemSound == "warn") source = "SystemExclamation";
                else { reason = "unsupported-system-sound"; return false; }
                flags |= 0x00010000; // SND_ALIAS
            }
            else
            {
                if (!SafeSoundFile(file, out source)) { reason = "unsafe-or-invalid-sound-file"; return false; }
                flags |= 0x00020000; // SND_FILENAME
            }
            // Recheck policy immediately before the native call, not only when queued.
            if (targetInstance != instance) { reason = "host-instance-changed"; return false; }
            if (deadline < Native.UtcNow()) { reason = "expired"; return false; }
            if (!force && !isTest)
            {
                int q = DshWindow.NotificationState();
                if (respectQuiet && (q == 1 || q == 2 || q == 3 || q == 4 || q == 6)) { reason = "system-quiet"; return false; }
                if (quietWhenFocused && DshWindow.Sample(true).Foreground) { reason = "foreground"; return false; }
            }
            try
            {
                if (!Native.PlaySoundW(source, IntPtr.Zero, flags)) { reason = "playback-start-failed"; return false; }
                soundStarts++;
                return true;
            }
            catch (Exception ex) { reason = "playback-start-failed"; WriteError("sound: " + ex.Message); return false; }
        }

        private void PlaySoundCommand(Dictionary<string, string> d, long deadline)
        {
            string id = Kv.Get(d, "id", "");
            if (!System.Text.RegularExpressions.Regex.IsMatch(id, "^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")) return;
            ReloadConfiguration(false);
            string reason;
            bool played = TryPlaySound(Kv.Get(d, "soundFile", ""), Kv.Get(d, "systemSound", ""), Kv.GetBool(d, "force", false), false,
                Kv.GetBool(d, "quietWhenFocused", true), Kv.GetBool(d, "respectQuiet", true), Kv.Get(d, "instance", ""), deadline, out reason);
            WriteReceipt(id, played ? "played" : "failed", reason);
            lastActive = Native.Now(); WriteState();
        }

        private bool WriteEvent(string type, string id, string sessionId, string taskId, ActionPacket action = null, string closeReason = "")
        {
            try
            {
                StringBuilder sb = new StringBuilder();
                sb.Append("instance=").Append(instance).Append('\n');
                sb.Append("type=").Append(type).Append('\n');
                sb.Append("id=").Append(Kv.Escape(id)).Append('\n');
                sb.Append("sessionId=").Append(Kv.Escape(sessionId)).Append('\n');
                sb.Append("taskId=").Append(Kv.Escape(taskId)).Append('\n');
                long at = action != null && action.AppliedAt > 0 ? action.AppliedAt : Native.UtcNow();
                sb.Append("ts=").Append(at).Append('\n');
                if (action != null)
                {
                    sb.Append("attemptId=").Append(action.Attempt).Append('\n');
                    sb.Append("deadline=").Append(action.Deadline).Append('\n');
                    sb.Append("action=").Append(action.Action).Append('\n');
                    sb.Append("ok=").Append(action.Ok ? "1" : "0").Append('\n');
                    sb.Append("stage=").Append(action.Stage).Append('\n');
                    sb.Append("reason=").Append(Kv.Escape(action.Reason)).Append('\n');
                }
                if (closeReason.Length > 0) sb.Append("closeReason=").Append(closeReason).Append('\n');
                string name = DateTime.UtcNow.Ticks + "-" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".kv";
                Kv.WriteAtomic(Path.Combine(eventDir, name), sb.ToString());
                return true;
            }
            catch (Exception ex) { WriteError("event-write: " + ex.GetType().Name); return false; }
        }

        private void WriteState()
        {
            long started = Native.Now();
            stateCount++;
            try
            {
                StringBuilder sb = new StringBuilder();
                sb.Append("pid=").Append(System.Diagnostics.Process.GetCurrentProcess().Id).Append('\n');
                sb.Append("visible=").Append(Visible ? "1" : "0").Append('\n');
                sb.Append("cards=").Append(cards.Count).Append('\n');
                sb.Append("width=").Append(Width).Append('\n');
                sb.Append("height=").Append(Height).Append('\n');
                sb.Append("x=").Append(Location.X).Append('\n');
                sb.Append("y=").Append(Location.Y).Append('\n');
                sb.Append("dpiScale=").Append(UiScale.ToString("0.###")).Append('\n');
                sb.Append("idleSeconds=").Append((Native.Now() - lastActive) / 1000).Append('\n');
                sb.Append("pumpCount=").Append(pumpCount).Append('\n');
                sb.Append("stateCount=").Append(stateCount).Append('\n');
                sb.Append("lastPumpMs=").Append(lastPumpMs).Append('\n');
                sb.Append("maxPumpMs=").Append(maxPumpMs).Append('\n');
                long phase = Native.Now();
                sb.Append("foreground=").Append(DshWindow.IsForeground() ? "1" : "0").Append('\n');
                sb.Append("foregroundMs=").Append(Native.Now() - phase).Append('\n');
                phase = Native.Now();
                sb.Append("hidden=").Append(DshWindow.IsHiddenToTray() ? "1" : "0").Append('\n');
                sb.Append("hiddenMs=").Append(Native.Now() - phase).Append('\n');
                phase = Native.Now();
                sb.Append("dshHwnd=").Append(DshWindow.Find().ToInt64()).Append('\n');
                sb.Append("findMs=").Append(Native.Now() - phase).Append('\n');
                phase = Native.Now();
                sb.Append("dshWindows=").Append(DshWindow.CountCandidates()).Append('\n');
                sb.Append("countMs=").Append(Native.Now() - phase).Append('\n');
                lastStateMs = Native.Now() - started;
                maxStateMs = Math.Max(maxStateMs, lastStateMs);
                sb.Append("lastStateMs=").Append(lastStateMs).Append('\n');
                sb.Append("maxStateMs=").Append(maxStateMs).Append('\n');
                var sample = DshWindow.Sample();
                sb.Append("dshProcess=").Append(DshWindow.ProcessName).Append('\n');
                sb.Append("windowMode=").Append(sample.Mode).Append('\n');
                sb.Append("windowKnown=").Append(sample.Known ? "1" : "0").Append('\n');
                sb.Append("trayKnown=0\n");
                sb.Append("notificationState=").Append(DshWindow.NotificationState()).Append('\n');
                sb.Append("sampleMs=").Append(sample.SampleMs).Append('\n');
                sb.Append("updatedAt=").Append(Native.UtcNow()).Append('\n');
                sb.Append("protocol=").Append(Program.ProtocolVersion).Append('\n');
                PipeControl pipe = controlPipe;
                sb.Append("pipeConnects=").Append(pipe == null ? 0 : pipe.Connects).Append('\n');
                sb.Append("pipeRejected=").Append(pipe == null ? 0 : pipe.Rejected).Append('\n');
                sb.Append("pipeApplied=").Append(pipe == null ? 0 : pipe.Applied).Append('\n');
                sb.Append("pipeAcks=").Append(pipe == null ? 0 : pipe.AckWritten).Append('\n');
                sb.Append("pipeRejectReason=").Append(Kv.Escape(pipe == null ? "" : pipe.LastRejectReason)).Append('\n');
                sb.Append("pipeName=").Append(Kv.Escape(pipe == null ? "" : pipe.Name)).Append('\n');
                sb.Append("pipeFault=").Append(Kv.Escape(pipe == null ? "" : pipe.LastFault)).Append('\n');
                sb.Append("processStartTime=").Append(Program.ProcessStartMs).Append('\n');
                sb.Append("helperVersion=").Append(typeof(Program).Assembly.GetName().Version.ToString(3)).Append('\n');
                sb.Append("imagePath=").Append(Kv.Escape(Program.ImagePath)).Append('\n');
                sb.Append("enabled=").Append(config.Enabled ? "1" : "0").Append('\n');
                sb.Append("borderless=").Append(config.Borderless ? "1" : "0").Append('\n');
                sb.Append("borderStyle=").Append(FormBorderStyle).Append('\n');
                sb.Append("pauseOnHover=").Append(config.PauseOnHover ? "1" : "0").Append('\n');
                sb.Append("clickToOpen=").Append(config.ClickToOpen ? "1" : "0").Append('\n');
                sb.Append("navigationSupported=").Append(config.NavigationSupported ? "1" : "0").Append('\n');
                sb.Append("opacity=").Append(Opacity.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture)).Append('\n');
                sb.Append("theme=").Append(Theme.Dark ? "dark" : "light").Append('\n');
                sb.Append("clearAllVisible=").Append(clearAll.Visible ? "1" : "0").Append('\n');
                sb.Append("reducedMotion=").Append(reducedMotion ? "1" : "0").Append('\n');
                sb.Append("maintenanceFault=").Append(Kv.Escape(maintenanceFault)).Append('\n');
                sb.Append("soundStarts=").Append(soundStarts).Append('\n');
                Rectangle work = Screen.PrimaryScreen.WorkingArea;
                sb.Append("workArea=").Append(work.X).Append('|').Append(work.Y).Append('|').Append(work.Width).Append('|').Append(work.Height).Append('\n');
                sb.Append("root=").Append(Kv.Escape(RootDir)).Append('\n');
                sb.Append("instance=").Append(instance).Append('\n');
                foreach (Card c in cards)
                {
                    sb.Append("cardId=").Append(Kv.Escape(c.Id)).Append('\n');
                    if (c.Message.IsTest)
                    {
                        sb.Append("cardTitle=").Append(Kv.Escape(c.Message.Title)).Append('\n');
                        sb.Append("cardDetail=").Append(Kv.Escape(c.Message.Detail)).Append('\n');
                    }
                    sb.Append("cardAction=").Append(Kv.Escape(c.Id)).Append('|').Append(c.PendingAction).Append('|').Append(c.OpenEnabled ? "1" : "0").Append('|').Append(c.MuteEnabled ? "1" : "0").Append('\n');
                    sb.Append("cardFeedback=").Append(Kv.Escape(c.Feedback)).Append('\n');
                    sb.Append("card=").Append(Kv.Escape(c.Key)).Append('|')
                      .Append(c.Count).Append('|')
                      .Append(c.RemainingMs).Append('|')
                      .Append(c.Hovering ? "1" : "0").Append('\n');
                }
                Kv.WriteAtomic(statePath, sb.ToString());
            }
            catch (Exception ex) { WriteError("state: " + ex.ToString()); }
        }

        private bool stopping;
        private void Shutdown()
        {
            try { if (controlPipe != null) controlPipe.Stop(); } catch { }
            if (stopping) return;
            stopping = true;
            tickTimer.Stop(); pollTimer.Stop(); stateTimer.Stop();
            foreach (Card card in cards.ToList())
            {
                CancelFocus(card);
                WriteEvent("closed", card.Id, card.SessionId, card.TaskId, null, "shutdown");
            }
            try { File.Delete(statePath); } catch (IOException ex) { WriteError("shutdown: " + ex.Message); }
            // Close() need not raise FormClosed for a never-shown, handleless form.
            // This dedicated process owns exactly one UI thread and one message loop.
            Application.ExitThread();
        }
        private void TickAll()
        {
            if (stopping || IsDisposed) return;
            ReloadConfiguration(false);
            foreach (Card c in cards.ToList()) c.Tick();
            long now = Native.UtcNow();
            if (unemitted.Count > 0)
            {
                foreach (KeyValuePair<string, ActionPacket> pair in unemitted.ToList())
                {
                    ActionPacket packet = pair.Value;
                    if (WriteEvent("action-applied", packet.Id, packet.SessionId, packet.TaskId, packet))
                    {
                        unemitted.Remove(pair.Key);
                        Card still = cards.FirstOrDefault(delegate(Card c) { return c.Id == packet.Id; });
                        if (still != null && packet.Action == "open" && packet.Ok) Dismiss(still, "opened");
                    }
                    else if (packet.Deadline <= now) unemitted.Remove(pair.Key);
                }
            }
            foreach (string key in appliedActions.Where(pair => pair.Value.Deadline <= now).Select(pair => pair.Key).ToList()) appliedActions.Remove(key);
        }

        /// Shared dispatch for authenticated pipe frames. Returns whether the message
        /// produced an applied mutation; the reply carries the reason when it did not.
        private bool DispatchControl(Dictionary<string, string> d, long deadline, out string reason)
        {
            reason = "";
            string type = Kv.Get(d, "type", "");
            if (type == "clear") { ClearCards(); return true; }
            if (type == "action-result") { ActionResult(d); return true; }
            if (type == "play-sound") { PlaySoundCommand(d, deadline); return true; }
            if (type == "dismiss")
            {
                string id = Kv.Get(d, "id", "");
                if (!System.Text.RegularExpressions.Regex.IsMatch(id, "^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")) { reason = "id-invalid"; return false; }
                Card card = cards.FirstOrDefault(delegate(Card c) { return c.Id == id; });
                if (card == null) { reason = "card-not-found"; return false; }
                Dismiss(card);
                return true;
            }
            if (type == "reload") { ReloadConfiguration(true); WriteState(); return true; }
            if (type == "exit") { Shutdown(); return true; }
            reason = "unsupported-type";
            return false;
        }

        private void Pump()
        {
            if (stopping || IsDisposed) return;
            long started = Native.Now();
            pumpCount++;
            try
            {
                // Lifecycle commands outrank delivery work: with a large or unreadable queue
                // backlog the shutdown request would otherwise expire before it is seen.
                string[] urgent = Program.AllowFileControl ? Directory.GetFiles(ctrlDir, "*.kv") : new string[0];
                Array.Sort(urgent, StringComparer.Ordinal);
                foreach (string f in urgent.Take(32))
                {
                    try
                    {
                        if (new FileInfo(f).Length > 32768) continue;
                        Dictionary<string, string> head = Kv.Parse(File.ReadAllText(f, Encoding.UTF8));
                        if (Kv.Get(head, "type", "") != "exit") continue;
                        File.Delete(f);
                        if (Kv.Get(head, "instance", "") != instance) continue;
                        long exitDeadline;
                        if (!long.TryParse(Kv.Get(head, "deadline", ""), out exitDeadline) || exitDeadline < Native.UtcNow()) continue;
                        Shutdown();
                        return;
                    }
                    catch (Exception ex) { WriteError("urgent-control: " + ex.GetType().Name); }
                }

                string[] notes = Directory.GetFiles(queueDir, "*.kv");
                Array.Sort(notes, StringComparer.Ordinal);
                foreach (string f in notes.Take(32))
                {
                    try
                    {
                        if (new FileInfo(f).Length > 32768) throw new FormatException("Notification too large");
                        string text = File.ReadAllText(f, Encoding.UTF8);
                        Add(NotifyMessage.FromKv(Kv.Parse(text)));
                        File.Delete(f);
                    }
                    catch (Exception ex)
                    {
                        WriteError("add: " + ex.GetType().Name + ": " + ex.Message);
                        try { File.Move(f, Path.Combine(RootDir, "rejected", Guid.NewGuid().ToString("N") + ".kv")); } catch { }
                    }
                }

                // Protocol 4: authenticated control messages from the named pipe. Each
                // frame is acknowledged on the connection it arrived on, and only after
                // the mutation succeeded, so a client can distinguish applied from lost.
                Dictionary<string, string> pipeMessage;
                string pipeRequestId;
                IntPtr pipeConnection;
                while (controlPipe != null && controlPipe.TryTake(out pipeMessage, out pipeRequestId, out pipeConnection))
                {
                    bool pipeOk = false;
                    string pipeReason = "";
                    try
                    {
                        if (Kv.Get(pipeMessage, "instance", "") != instance) pipeReason = "instance-mismatch";
                        else
                        {
                            long pipeDeadline;
                            if (!long.TryParse(Kv.Get(pipeMessage, "deadline", ""), out pipeDeadline) || pipeDeadline < Native.UtcNow()) pipeReason = "expired";
                            else pipeOk = DispatchControl(pipeMessage, pipeDeadline, out pipeReason);
                        }
                    }
                    catch (Exception ex) { pipeReason = "pipe-dispatch-failed"; WriteError("pipe: " + ex.GetType().Name); }
                    controlPipe.Ack(pipeConnection, pipeRequestId, pipeOk, pipeReason);
                    controlPipe.Applied++;
                    lastActive = Native.Now();
                }

                string[] ctrls = Program.AllowFileControl ? Directory.GetFiles(ctrlDir, "*.kv") : new string[0];
                Array.Sort(ctrls, StringComparer.Ordinal);
                foreach (string f in ctrls.Take(32))
                {
                    try
                    {
                        if (new FileInfo(f).Length > 32768) { File.Delete(f); continue; }
                        Dictionary<string, string> d = Kv.Parse(File.ReadAllText(f, Encoding.UTF8));
                        File.Delete(f);
                        if (Kv.Get(d, "instance", "") != instance) continue;
                        long deadline;
                        if (!long.TryParse(Kv.Get(d, "deadline", ""), out deadline) || deadline < Native.UtcNow()) continue;
                        string type = Kv.Get(d, "type", "");
                        if (type == "clear") ClearCards();
                        else if (type == "action-result") ActionResult(d);
                        else if (type == "play-sound") PlaySoundCommand(d, deadline);
                        else if (type == "dismiss")
                        {
                            string id = Kv.Get(d, "id", "");
                            Card card = cards.FirstOrDefault(delegate(Card c) { return c.Id == id; });
                            if (card != null) Dismiss(card);
                        }
                        else if (type == "reload")
                        {
                            ReloadConfiguration(true); WriteState();
                        }
                        else if (type == "exit") { Shutdown(); return; }
                    }
                    catch (Exception ex) { WriteError("control: " + ex.Message); }
                }

                MaintainStorage();
                double idleMin = (Native.Now() - lastActive) / 60000.0;
                if (cards.Count == 0 && idleMin >= config.IdleMinutes) Shutdown();
            }
            catch (Exception ex) { WriteError("pump: " + ex.ToString()); }
            finally
            {
                lastPumpMs = Native.Now() - started;
                maxPumpMs = Math.Max(maxPumpMs, lastPumpMs);
            }
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            Shutdown();
            base.OnFormClosed(e);
        }
    }

    internal static class Program
    {
        internal const int ProtocolVersion = 4;
        // Wall-clock start time of this process, used to tell a reused PID from the original.
        // The pipe server must reject frames addressed to a different host instance.
        internal static string HostInstanceForPipe = "";
        internal static bool AllowFileControl = false;

        internal static readonly long ProcessStartMs = (long)(System.Diagnostics.Process.GetCurrentProcess().StartTime.ToUniversalTime()
            - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
        internal static readonly string ImagePath = Application.ExecutablePath;
        private static bool HasReparseComponent(string path)
        {
            string current = Path.GetFullPath(path);
            while (current != null && current.Length > 0)
            {
                try
                {
                    FileAttributes attributes = File.GetAttributes(current);
                    if ((attributes & FileAttributes.ReparsePoint) != 0) return true;
                }
                catch (FileNotFoundException) { }
                catch (DirectoryNotFoundException) { }
                string parent = Path.GetDirectoryName(current);
                if (parent == null || parent.Length == 0 || parent == current) break;
                current = parent;
            }
            return false;
        }

        [STAThread]
        private static void Main(string[] args)
        {
            try { Native.SetProcessDPIAware(); } catch { }

            string root = args.Length > 0
                ? args[0]
                : Path.Combine(Path.GetTempPath(), "dsh-task-notifier");
            // Protocol 4 authenticates control traffic over the named pipe. The legacy
            // file channel is unauthenticated by construction, so it is only honoured
            // when a caller explicitly opts in (isolated tests / diagnostics).
            Program.AllowFileControl = false;
            uint desktopHostPid = 0;
            for (int i = 1; i < args.Length; i++)
            {
                if (args[i] == "--allow-file-control") Program.AllowFileControl = true;
                else if (args[i] == "--desktop-host-pid" && i + 1 < args.Length)
                    UInt32.TryParse(args[++i], out desktopHostPid);
            }
            DshWindow.BindDesktopHost(desktopHostPid);


            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            root = Path.GetFullPath(root);
            // Ownership of the IPC directory is part of what the runtime is asked to trust,
            // so a junction or symlink anywhere in the chain is refused rather than followed.
            if (HasReparseComponent(root))
            {
                Console.Error.WriteLine("root-rejected: reparse-point");
                Environment.ExitCode = 21;
                return;
            }
            Directory.CreateDirectory(root);
            // Diagnostics must never block startup: write to stderr only.
            Console.Error.WriteLine("startup pid=" + System.Diagnostics.Process.GetCurrentProcess().Id + " root=" + root);
            string instance;
            using (var hash = System.Security.Cryptography.SHA256.Create())
            {
                string normalizedRoot = root.Replace('/', '\\');
                instance = BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(normalizedRoot.ToUpperInvariant()))).Replace("-", "").Substring(0, 24);
            }
            bool created = false;
            using (Mutex mutex = new Mutex(true, "Local\\dsh-notifier-host-" + instance, out created))
            {
                if (!created) { Console.Error.WriteLine("mutex-held, exiting"); return; }
                try
                {
                    Console.Error.WriteLine("mutex acquired, entering message loop");
                    Application.Run(new Host(root));
                    Console.Error.WriteLine("message loop exited");
                }
                catch (Exception ex)
                {
                    Console.Error.WriteLine("host-error: " + ex.GetType().Name);
                    Environment.ExitCode = 20;
                }
            }
        }
    }
}
