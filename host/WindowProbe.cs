using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.IO;
using System.Text;

namespace DshNotify
{
    // A PID (even with a process name) is not a profile/session binding.  The
    // native host currently has no trusted source for this tuple, so policy must
    // reject incomplete or caller-asserted identity data.
    internal sealed class WindowBindingData
    {
        public string ProfileId = "";
        public string SessionId = "";
        public int ExpectedPid = 0;
        public long ExpectedStartTime = 0;
        public string UserIdentity = "";
    }

    internal sealed class WindowObservation
    {
        public string ProfileId = "";
        public string SessionId = "";
        public int Pid = 0;
        public long StartTime = 0;
        public string UserIdentity = "";
    }

    internal enum WindowBindingDecision
    {
        Blocked,
        Trusted
    }

    // Pure, side-effect-free policy seam.  It is deliberately strict: every
    // identity dimension must be present in both records and match exactly.
    internal static class WindowTrustPolicy
    {
        public static WindowBindingDecision Evaluate(WindowBindingData expected, WindowObservation observed)
        {
            if (expected == null || observed == null) return WindowBindingDecision.Blocked;
            if (String.IsNullOrEmpty(expected.ProfileId) || String.IsNullOrEmpty(expected.SessionId)
                || expected.ExpectedPid <= 0 || expected.ExpectedStartTime <= 0
                || String.IsNullOrEmpty(expected.UserIdentity)) return WindowBindingDecision.Blocked;
            if (String.IsNullOrEmpty(observed.ProfileId) || String.IsNullOrEmpty(observed.SessionId)
                || observed.Pid <= 0 || observed.StartTime <= 0
                || String.IsNullOrEmpty(observed.UserIdentity)) return WindowBindingDecision.Blocked;
            if (!String.Equals(expected.ProfileId, observed.ProfileId, StringComparison.Ordinal)
                || !String.Equals(expected.SessionId, observed.SessionId, StringComparison.Ordinal)
                || expected.ExpectedPid != observed.Pid
                || expected.ExpectedStartTime != observed.StartTime
                || !String.Equals(expected.UserIdentity, observed.UserIdentity, StringComparison.Ordinal))
                return WindowBindingDecision.Blocked;
            return WindowBindingDecision.Trusted;
        }

        public static bool IsTrusted(WindowBindingData expected, WindowObservation observed)
        {
            return Evaluate(expected, observed) == WindowBindingDecision.Trusted;
        }

        public static bool HasCompleteTuple(WindowBindingData binding)
        {
            return binding != null && !String.IsNullOrEmpty(binding.ProfileId)
                && !String.IsNullOrEmpty(binding.SessionId) && binding.ExpectedPid > 0
                && binding.ExpectedStartTime > 0 && !String.IsNullOrEmpty(binding.UserIdentity);
        }
    }

    // Native image-name queries are intentionally not used as authorization:
    // process names cannot prove profile, session, creation-time or user.
    internal sealed class WindowSnapshot
    {
        public IntPtr Hwnd;
        public bool Foreground;
        public bool Visible;
        public bool Minimized;
        public bool Known;
        public int Candidates;
        public long SampleMs;
        public long At;
        public string Mode { get { return !Known ? "unknown" : Minimized ? "minimized" : !Visible ? "hidden" : Foreground ? "foreground" : "background"; } }
    }

    internal static class DshWindow
    {
        public static string ProcessName = "DeepSeek Harness";
        public static int TargetPid;

        // Window activation belongs to this Desktop Host's own Electron parent.
        // targetPid/processName in config are only observations for notification policy.
        private static ProcessIdentity desktopOwner, boundHost;
        private sealed class ProcessIdentity
        {
            public uint Pid;
            public uint Session;
            public long Created;
            public string Image;
            public string Sid;
        }

        public static void BindDesktopHost(uint hostPid)
        {
            if (hostPid == 0) return;
            try
            {
                uint self = (uint)System.Diagnostics.Process.GetCurrentProcess().Id;
                var parents = PipeControl.Snapshot();
                var previous = ObserveProcess(self);
                if (previous == null) return;
                // The Windows Job runner can sit between the Helper and Node Host.
                uint parent;
                for (int depth = 0; depth < 8 && parents.TryGetValue(previous.Pid, out parent); depth++)
                {
                    var ancestor = ObserveProcess(parent);
                    // A reused parent PID cannot be newer than the child it created.
                    if (ancestor == null || ancestor.Created > previous.Created || ancestor.Pid == previous.Pid
                        || ancestor.Session != previous.Session || ancestor.Sid != previous.Sid) return;
                    if (ancestor.Pid == hostPid)
                    {
                        uint ownerPid;
                        if (!parents.TryGetValue(hostPid, out ownerPid) || ownerPid == hostPid) return;
                        var owner = ObserveProcess(ownerPid);
                        if (owner != null && owner.Created <= ancestor.Created && owner.Session == ancestor.Session
                            && owner.Sid == ancestor.Sid && String.Equals(owner.Image, ancestor.Image, StringComparison.OrdinalIgnoreCase))
                        {
                            desktopOwner = owner;
                            boundHost = ancestor;
                        }
                        return;
                    }
                    previous = ancestor;
                }
            }
            catch { /* No usable binding: notifications remain available, without window actions. */ }
        }

        private static ProcessIdentity ObserveProcess(uint pid)
        {
            if (pid == 0) return null;
            IntPtr process = OpenProcess(0x101000, false, pid); // synchronize + query limited information
            if (process == IntPtr.Zero) return null;
            try
            {
                uint session;
                long created, exited, kernel, user;
                var image = new StringBuilder(32768); uint count = (uint)image.Capacity;
                if (WaitForSingleObject(process, 0) != 258 || !ProcessIdToSessionId(pid, out session)
                    || !GetProcessTimes(process, out created, out exited, out kernel, out user)
                    || created <= 0 || !QueryFullProcessImageNameW(process, 0, image, ref count)) return null;
                string sid = PipeControl.ProcessSid(pid);
                if (String.IsNullOrEmpty(sid) || WaitForSingleObject(process, 0) != 258) return null;
                return new ProcessIdentity { Pid = pid, Session = session, Created = created, Image = image.ToString(), Sid = sid };
            }
            finally { CloseHandle(process); }
        }

        public static bool HasTrustedBinding
        {
            get { return desktopOwner != null; }
        }

        private static bool IsCurrent(ProcessIdentity expected)
        {
            if (expected == null) return false;
            var current = ObserveProcess(expected.Pid);
            return current != null && current.Created == expected.Created && current.Session == expected.Session
                && current.Sid == expected.Sid && String.Equals(current.Image, expected.Image, StringComparison.OrdinalIgnoreCase);
        }

        public static bool CanAuthorizeDangerousAction()
        {
            return HasTrustedBinding && IsCurrent(boundHost) && IsCurrent(desktopOwner);
        }
        private static WindowSnapshot last;
        private static string lastIdentity;
        private sealed class NameEntry { public string Name; public long At; }
        private static readonly Dictionary<uint, NameEntry> names = new Dictionary<uint, NameEntry>();

        [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool QueryFullProcessImageNameW(IntPtr process, uint flags, StringBuilder name, ref uint size);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
        [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr process, uint milliseconds);
        [DllImport("kernel32.dll")] static extern bool ProcessIdToSessionId(uint pid, out uint session);
        [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr process, out long created, out long exited, out long kernel, out long user);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder name, int size);
        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint command);
        [DllImport("user32.dll", SetLastError = true)] public static extern bool ShowWindowAsync(IntPtr h, int cmd);
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
        [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
        [DllImport("gdi32.dll")] static extern int GetDeviceCaps(IntPtr hdc, int index);
        [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr hwnd);
        [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr hwnd, IntPtr hdc);

        /// <summary>System DPI scale read from the screen device caps, without a Graphics context.</summary>
        public static double UiScale()
        {
            try
            {
                IntPtr screen = GetDC(IntPtr.Zero);
                if (screen == IntPtr.Zero) return 1.0;
                try
                {
                    int dpi = GetDeviceCaps(screen, 88); // LOGPIXELSX
                    if (dpi <= 0) return 1.0;
                    double scale = dpi / 96.0;
                    return scale <= 0 || scale > 4 ? 1.0 : scale;
                }
                finally { ReleaseDC(IntPtr.Zero, screen); }
            }
            catch { return 1.0; }
        }

        private static bool Matches(uint pid, long now)
        {
            if (pid == 0) return false;
            if (TargetPid > 0) return pid == (uint)TargetPid;
            NameEntry entry;
            if (!names.TryGetValue(pid, out entry) || now - entry.At > 1000)
            {
                entry = new NameEntry { At = now, Name = "" };
                IntPtr p = OpenProcess(0x1000, false, pid);
                if (p != IntPtr.Zero)
                {
                    try
                    {
                        var buf = new StringBuilder(2048); uint count = (uint)buf.Capacity;
                        if (QueryFullProcessImageNameW(p, 0, buf, ref count)) entry.Name = Path.GetFileNameWithoutExtension(buf.ToString());
                    }
                    finally { CloseHandle(p); }
                }
                names[pid] = entry;
            }
            return string.Equals(entry.Name, ProcessName, StringComparison.OrdinalIgnoreCase);
        }

        public static WindowSnapshot Sample(bool force = false)
        {
            long now = Native.Now();
            string identity = ProcessName + ":" + TargetPid;
            if (!force && last != null && lastIdentity == identity && now - last.At < 500) return last;
            if (names.Count > 512) names.Clear();
            var snapshot = new WindowSnapshot { At = now };
            IntPtr fg = Native.GetForegroundWindow(); uint fgPid;
            Native.GetWindowThreadProcessId(fg, out fgPid);
            snapshot.Foreground = Matches(fgPid, now);
            long bestArea = -1;
            Native.EnumWindows(delegate(IntPtr h, IntPtr unused)
            {
                uint pid; Native.GetWindowThreadProcessId(h, out pid);
                if (!Matches(pid, now)) return true;
                if (Native.GetWindowTextLengthW(h) <= 0) return true;
                var cls = new StringBuilder(128); GetClassNameW(h, cls, cls.Capacity);
                if (TargetPid <= 0 && cls.ToString() != "Chrome_WidgetWin_1") return true;
                Native.RECT rect;
                if (!Native.GetWindowRect(h, out rect)) return true;
                long width = Math.Max(0, rect.R - rect.L), height = Math.Max(0, rect.B - rect.T);
                // Windows reports the iconic thumbnail rectangle for minimized windows (often
                // only ~150x26 px). It is still a valid, identifiable DSH window and means
                // background, not unknown; only apply normal geometry bounds to restored windows.
                bool minimized = Native.IsIconic(h);
                if (width < 120 || (!minimized && height < 40)) return true;
                snapshot.Candidates++;
                long area = width * height;
                if (area > bestArea) { bestArea = area; snapshot.Hwnd = h; }
                return true;
            }, IntPtr.Zero);
            // Multiple main windows cannot be safely attributed to this profile.
            snapshot.Known = snapshot.Hwnd != IntPtr.Zero && snapshot.Candidates == 1;
            if (snapshot.Known)
            {
                snapshot.Visible = Native.IsWindowVisible(snapshot.Hwnd);
                snapshot.Minimized = Native.IsIconic(snapshot.Hwnd);
            }
            // A hidden native window does NOT prove the shell put it in the tray.
            snapshot.SampleMs = Native.Now() - now;
            last = snapshot; lastIdentity = identity;
            return snapshot;
        }

        private static bool IsDesktopWindow(IntPtr window)
        {
            uint pid;
            Native.GetWindowThreadProcessId(window, out pid);
            if (desktopOwner == null || pid != desktopOwner.Pid || !IsWindow(window) || Native.GetWindowTextLengthW(window) <= 0) return false;
            var cls = new StringBuilder(128);
            return GetClassNameW(window, cls, cls.Capacity) > 0 && cls.ToString() == "Chrome_WidgetWin_1"
                && GetWindow(window, 4 /* GW_OWNER */) == IntPtr.Zero;
        }

        public static IntPtr Find()
        {
            if (!CanAuthorizeDangerousAction()) return IntPtr.Zero;
            IntPtr found = IntPtr.Zero;
            int count = 0;
            bool enumerated = Native.EnumWindows(delegate(IntPtr h, IntPtr unused)
            {
                if (IsDesktopWindow(h)) { found = h; count++; }
                return true;
            }, IntPtr.Zero);
            return enumerated && count == 1 ? found : IntPtr.Zero;
        }
        public static bool IsForeground() { return Sample().Foreground; }
        public static bool IsHiddenToTray() { var s = Sample(); return s.Known && !s.Visible && !s.Minimized; }
        public static int CountCandidates() { return Sample().Candidates; }
        public static int NotificationState()
        {
            int state;
            return SHQueryUserNotificationState(out state) == 0 ? state : 0;
        }
        public static string LastFocusDiagnostic = "";

        /// <summary>Called and cancelled on the owning WinForms UI thread. No sleep,
        /// nested message pump or background WinForms access is performed.</summary>
        public sealed class FocusOperation : IDisposable
        {
            private readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
            private Action<bool, string> completed;
            private readonly long deadline;
            private IntPtr target;
            private bool started;
            private readonly bool blocked;
            public bool IsCompleted { get; private set; }
            public string Reason { get; private set; }

            internal FocusOperation(Action<bool, string> callback, int timeoutMs, bool blocked = false)
            {
                if (callback == null) throw new ArgumentNullException("callback");
                completed = callback;
                this.blocked = blocked;
                deadline = Native.Now() + Math.Max(25, Math.Min(5000, timeoutMs));
                Reason = "";
                timer.Interval = 25;
                timer.Tick += Tick;
                // Always complete from a later tick, including invalid targets,
                // so callers can store this operation before their callback runs.
                timer.Start();
            }

            internal static FocusOperation Blocked(Action<bool, string> callback, string reason)
            {
                FocusOperation operation = new FocusOperation(callback, 25, true);
                operation.Reason = reason;
                return operation;
            }

            private void Tick(object sender, EventArgs args)
            {
                if (IsCompleted) return;
                try
                {
                    if (blocked)
                    {
                        Finish(false, Reason.Length == 0 ? "window-binding-untrusted" : Reason);
                        return;
                    }
                    if (!started)
                    {
                        started = true;
                        target = Find();
                        if (target == IntPtr.Zero || !CanAuthorizeDangerousAction() || !IsDesktopWindow(target))
                        { Finish(false, "window-unavailable"); return; }
                        ShowWindowAsync(target, Native.IsIconic(target) ? Native.SW_RESTORE : Native.SW_SHOW);
                    }
                    if (!CanAuthorizeDangerousAction() || !IsDesktopWindow(target))
                    { Finish(false, "window-changed"); return; }
                    if (Native.Now() >= deadline)
                    {
                        LastFocusDiagnostic += " finalMinimized=" + Native.IsIconic(target) + " finalVisible=" + Native.IsWindowVisible(target) + " foreground=" + Native.GetForegroundWindow();
                        var flash = new Native.FLASHWINFO { hwnd = target, dwFlags = Native.FLASHW_ALL | Native.FLASHW_TIMERNOFG, uCount = 3 };
                        flash.cbSize = Marshal.SizeOf(typeof(Native.FLASHWINFO));
                        Native.FlashWindowEx(ref flash);
                        Finish(false, "focus-timeout"); return;
                    }
                    if (!Native.IsIconic(target) && Native.IsWindowVisible(target))
                    {
                        Native.SetForegroundWindow(target);
                        if (Native.GetForegroundWindow() == target) Finish(true, "app-woken");
                    }
                }
                catch (Exception error)
                {
                    LastFocusDiagnostic += " failure=" + error.GetType().Name;
                    Finish(false, "focus-failed");
                }
            }

            private void Finish(bool ok, string reason)
            {
                if (IsCompleted) return;
                IsCompleted = true; Reason = reason;
                timer.Stop(); timer.Tick -= Tick; timer.Dispose();
                var callback = completed; completed = null;
                // State/resources are terminal even if the owner callback throws.
                if (callback != null) callback(ok, reason);
            }
            public void Cancel() { Finish(false, "cancelled"); }
            public void Dispose() { Cancel(); }
        }

        public static FocusOperation FocusAsync(Action<bool, string> completed, int timeoutMs = 1500)
        {
            if (!CanAuthorizeDangerousAction())
                return FocusOperation.Blocked(completed, "window-binding-untrusted");
            return new FocusOperation(completed, timeoutMs);
        }
    }
}
