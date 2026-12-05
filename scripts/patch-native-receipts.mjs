import {readFileSync,writeFileSync} from 'node:fs';
const file=new URL('../host/NotifierHost.cs',import.meta.url);let s=readFileSync(file,'utf8');
function r(a,b){if(s.split(a).length!==2)throw Error('Patch mismatch '+a.slice(0,110));s=s.replace(a,b);}
r('        public int IdleMinutes = 10;',`        public int IdleMinutes = 10;
        public int StackLimit = 3;
        public bool PauseOnHover = true;
        public bool ClickToOpen = true;
        public double Opacity = 0.97;
        public string Position = "bottom-right";`);
r('                c.IdleMinutes = Kv.GetInt(d, "idleMinutes", 10);',`                c.IdleMinutes = Kv.GetInt(d, "idleMinutes", 10);
                c.StackLimit = Math.Max(1, Math.Min(5, Kv.GetInt(d, "stackLimit", 3)));
                c.PauseOnHover = Kv.GetBool(d, "pauseOnHover", true);
                c.ClickToOpen = Kv.GetBool(d, "clickToOpen", true);
                c.Position = Kv.Get(d, "position", "bottom-right");
                double opacity;
                if (double.TryParse(Kv.Get(d, "opacity", "0.97"), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out opacity))
                    c.Opacity = Math.Max(0.8, Math.Min(1, opacity));`);
r('        private long deadline;',`        private long deadline;
        private bool acknowledged;
        public NotifyMessage Message;`);
r('            this.host = host;','            this.host = host;\n            Message = m;');
r('            openBtn = ActionButton("查看会话", s);\n            openBtn.Click += delegate { host.RaiseOpen(this); host.Dismiss(this); };','            openBtn = ActionButton("打开 DSH", s);\n            openBtn.Enabled = host.ClickToOpen;\n            openBtn.Click += delegate { host.RaiseOpen(this); };');
r('            muteBtn.Click += delegate { host.RaiseMute(this); host.Dismiss(this); };','            muteBtn.Enabled = SessionId.Length > 0;\n            muteBtn.Click += delegate { muteBtn.Enabled = false; host.RaiseMute(this); };');
r('                if (c is Button) continue;','                c.MouseEnter += delegate { SetHover(true); };\n                c.MouseLeave += delegate { CheckLeave(); };\n                if (c is Button) continue;');
r('                c.MouseEnter += delegate { SetHover(true); };\n                c.MouseLeave += delegate { CheckLeave(); };\n                c.Click += delegate { host.RaiseOpen(this); host.Dismiss(this); };','                c.Click += delegate { host.RaiseOpen(this); };');
r('            Click += delegate { host.RaiseOpen(this); host.Dismiss(this); };','            Click += delegate { host.RaiseOpen(this); };');
r('            if (Hovering == on) return;', '            if (!host.PauseOnHover || Hovering == on) return;');
r('            if (DurationMs <= 0 || Paused) return;','            if (host.PauseOnHover) SetHover(ClientRectangle.Contains(PointToClient(Cursor.Position)));\n            if (DurationMs <= 0 || Paused) return;');
r('            base.OnPaint(e);\n            if (DurationMs <= 0) return;',`            base.OnPaint(e);
            if (!acknowledged && Visible && host.Visible)
            {
                acknowledged = true;
                BeginInvoke((MethodInvoker)delegate { if (!IsDisposed) host.AcknowledgeShown(this); });
            }
            if (DurationMs <= 0) return;`);
r('            m.Id = Kv.Get(d, "id", Guid.NewGuid().ToString("N"));','            m.Id = Kv.Get(d, "id", "");\n            if (!System.Text.RegularExpressions.Regex.IsMatch(m.Id, "^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")) throw new FormatException("Invalid notification id");');
r('            m.Title = Kv.Get(d, "title", "DSH");','            m.Title = Kv.Get(d, "title", "DSH");\n            if (m.Title.Length > 300) throw new FormatException("Title too long");');
r('            m.Detail = Kv.Get(d, "detail", "");','            m.Detail = Kv.Get(d, "detail", "");\n            if (m.Detail.Length > 4000) throw new FormatException("Detail too long");');
r('            m.DurationMs = Kv.GetInt(d, "durationMs", 25000);','            m.DurationMs = Math.Max(0, Math.Min(120000, Kv.GetInt(d, "durationMs", 25000)));');
r('            Directory.CreateDirectory(eventDir);','            Directory.CreateDirectory(eventDir);\n            Directory.CreateDirectory(Path.Combine(root, "receipts"));\n            Directory.CreateDirectory(Path.Combine(root, "rejected"));');
r('        protected override bool ShowWithoutActivation { get { return true; } }',`        public bool PauseOnHover { get { return config.PauseOnHover; } }
        public bool ClickToOpen { get { return config.ClickToOpen; } }
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override void SetVisibleCore(bool value) { base.SetVisibleCore(value && cards.Count > 0); }`);
r('            int x = area.Right - CardWidth - (int)(20 * UiScale);\n            int y = area.Bottom - Height - (int)(20 * UiScale);','            int x = config.Position.EndsWith("left") ? area.Left + (int)(20 * UiScale) : area.Right - CardWidth - (int)(20 * UiScale);\n            int y = config.Position.StartsWith("top") ? area.Top + (int)(20 * UiScale) : area.Bottom - Height - (int)(20 * UiScale);');
r('            int x = area.Right - CardWidth - (int)(20 * UiScale);\n            int bottom = area.Bottom - (int)(20 * UiScale);\n            int top = bottom - total;', '            int x = config.Position.EndsWith("left") ? area.Left + (int)(20 * UiScale) : area.Right - CardWidth - (int)(20 * UiScale);\n            int bottom = area.Bottom - (int)(20 * UiScale);\n            int top = config.Position.StartsWith("top") ? area.Top + (int)(20 * UiScale) : bottom - total;\n            top = Math.Max(area.Top, top);\n            Width = CardWidth;');
r('            config = HostConfig.Load(configPath);\n            Theme.Dark = ResolveDark();\n\n            Card existing', '            config = HostConfig.Load(configPath);\n            Theme.Dark = ResolveDark();\n            Opacity = config.Opacity;\n\n            Card existing');
r(`            if (existing != null)
            {
                existing.SetCount(existing.Count + 1);
                existing.Invalidate();
                Relayout();
                WriteState();
                return;
            }

            Card card = new Card(this, m, CardWidth);`, `            int count = existing == null ? 1 : existing.Count + 1;
            if (existing != null)
            {
                WriteEvent("closed", existing.Id, existing.SessionId, existing.TaskId);
                cards.Remove(existing); Controls.Remove(existing); existing.Dispose();
            }
            Card card = new Card(this, m, CardWidth);
            card.SetCount(count);`);
r('            while (cards.Count > 3)','            while (cards.Count > config.StackLimit)');
r('                cards.RemoveAt(0);','                WriteEvent("closed", oldest.Id, oldest.SessionId, oldest.TaskId);\n                cards.RemoveAt(0);');
r('            if (!cards.Remove(card)) return;','            if (!cards.Remove(card)) return;\n            WriteEvent("closed", card.Id, card.SessionId, card.TaskId);');
r(`            // 先记账再唤起：唤起失败也必须留下「用户点过」的痕迹
            WriteEvent("click", card.Id, card.SessionId, card.TaskId);
            try { DshWindow.Focus(); }
            catch (Exception ex) { WriteError("focus: " + ex.Message); }`, `            if (!ClickToOpen) return;
            try
            {
                if (DshWindow.Focus())
                {
                    WriteEvent("opened", card.Id, card.SessionId, card.TaskId);
                    Dismiss(card);
                }
                else WriteEvent("open-failed", card.Id, card.SessionId, card.TaskId);
            }
            catch (Exception ex) { WriteError("focus: " + ex.Message); }`);
r('            WriteEvent("mute", card.Id, card.SessionId, card.TaskId);','            WriteEvent("mute-request", card.Id, card.SessionId, card.TaskId);');
r('        private void WriteError(string message)',`        public void AcknowledgeShown(Card card)
        {
            if (card.IsDisposed || !cards.Contains(card) || !card.Visible || !Visible || !Native.IsWindowVisible(Handle)) return;
            string receipt = "type=shown\\nid=" + Kv.Escape(card.Id) + "\\ninstance=" + instance
                + "\\npid=" + System.Diagnostics.Process.GetCurrentProcess().Id + "\\nshownAt="
                + DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + "\\n";
            try { Kv.WriteAtomic(Path.Combine(RootDir, "receipts", card.Id + ".kv"), receipt); }
            catch (Exception ex) { WriteError("receipt: " + ex.Message); }
            WriteEvent("shown", card.Id, card.SessionId, card.TaskId);
        }

        private void WriteError(string message)`);
r('                sb.Append("type=").Append(type).Append(\'\\n\');','                sb.Append("instance=").Append(instance).Append(\'\\n\');\n                sb.Append("type=").Append(type).Append(\'\\n\');');
r('                    sb.Append("card=").Append(Kv.Escape(c.Key)).Append(\'|\')','                    sb.Append("cardId=").Append(Kv.Escape(c.Id)).Append(\'\\n\');\n                    sb.Append("cardTitle=").Append(Kv.Escape(c.Message.Title)).Append(\'\\n\');\n                    sb.Append("cardDetail=").Append(Kv.Escape(c.Message.Detail)).Append(\'\\n\');\n                    sb.Append("card=").Append(Kv.Escape(c.Key)).Append(\'|\')');
r('                foreach (string f in notes)','                foreach (string f in notes.Take(32))');
r('                        string text = File.ReadAllText(f, Encoding.UTF8);\n                        File.Delete(f);\n                        Add(NotifyMessage.FromKv(Kv.Parse(text)));','                        if (new FileInfo(f).Length > 32768) throw new FormatException("Notification too large");\n                        string text = File.ReadAllText(f, Encoding.UTF8);\n                        Add(NotifyMessage.FromKv(Kv.Parse(text)));\n                        File.Delete(f);');
r('                    catch (Exception ex) { WriteError("add: " + ex.GetType().Name + ": " + ex.Message); }',`                    catch (Exception ex)
                    {
                        WriteError("add: " + ex.GetType().Name + ": " + ex.Message);
                        try { File.Move(f, Path.Combine(RootDir, "rejected", Guid.NewGuid().ToString("N") + ".kv")); } catch { }
                    }`);
r('                    catch { }\n                }\n\n                double idleMin', '                    catch (Exception ex) { WriteError("control: " + ex.Message); }\n                }\n\n                double idleMin');
writeFileSync(file,s);
