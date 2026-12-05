import {readFileSync,writeFileSync} from 'node:fs';
const file=new URL('../host/NotifierHost.cs',import.meta.url);let s=readFileSync(file,'utf8');
function r(a,b){if(s.split(a).length!==2)throw Error('Patch mismatch '+a.slice(0,100));s=s.replace(a,b);}
r('        public string SoundFile = "";','        public string SoundFile = "";\n        public string SystemSound = "";\n        public string Instance = "";\n        public long Deadline;\n        public string TriggerMode = "background";\n        public bool IsTest;\n        public bool RespectQuiet = true;');
r('            m.SoundFile = Kv.Get(d, "soundFile", "");',`            m.SoundFile = Kv.Get(d, "soundFile", "");
            m.SystemSound = Kv.Get(d, "systemSound", "");
            m.Instance = Kv.Get(d, "instance", "");
            if (!long.TryParse(Kv.Get(d, "deadline", ""), out m.Deadline)) throw new FormatException("Missing notification deadline");
            m.TriggerMode = Kv.Get(d, "triggerMode", "background");
            m.IsTest = Kv.GetBool(d, "isTest", false);
            m.RespectQuiet = Kv.GetBool(d, "respectQuiet", true);`);
r('            lastActive = Native.Now();\n            config = HostConfig.Load(configPath);',`            lastActive = Native.Now();
            string refusal = RenderRefusal(m);
            if (refusal != "") { WriteReceipt(m.Id, "suppressed", refusal); return; }
            config = HostConfig.Load(configPath);`);
r('            PlaySound(m.SoundFile);','            PlaySound(m.SoundFile, m.SystemSound);');
r('        private void PlaySound(string file)\n        {','        private void PlaySound(string file, string systemSound = "")\n        {');
r('            if (file == null || file.Length == 0 || !File.Exists(file)) return;',`            if (systemSound != "")
            {
                if (systemSound == "success") System.Media.SystemSounds.Asterisk.Play();
                else if (systemSound == "error") System.Media.SystemSounds.Hand.Play();
                else if (systemSound == "warn") System.Media.SystemSounds.Exclamation.Play();
                return;
            }
            if (file == null || file.Length == 0 || !File.Exists(file)) return;`);
const a=s.indexOf('            string receipt = "type=shown'),b=s.indexOf('            WriteEvent("shown",',a);
if(a<0||b<0)throw Error('Receipt block absent');s=s.slice(0,a)+'            WriteReceipt(card.Id, "shown", "");\n'+s.slice(b);
r('        private void WriteError(string message)',`        private string RenderRefusal(NotifyMessage message)
        {
            if (message.Instance != instance) return "host-instance-changed";
            if (message.Deadline < DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()) return "expired";
            if (message.IsTest) return "";
            int q = DshWindow.NotificationState();
            if (message.RespectQuiet && (q == 1 || q == 2 || q == 3 || q == 4 || q == 6)) return "system-quiet";
            var state = DshWindow.Sample(true);
            if (message.TriggerMode == "always") return "";
            if (message.TriggerMode == "tray-only") return "tray-state-unavailable";
            if (!state.Known) return "window-state-unavailable";
            return state.Foreground ? "foreground" : "";
        }

        private void WriteReceipt(string id, string type, string reason)
        {
            string receipt = "type=" + type + "\\nid=" + Kv.Escape(id) + "\\ninstance=" + instance
                + "\\npid=" + System.Diagnostics.Process.GetCurrentProcess().Id + "\\nshownAt="
                + DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + "\\nreason=" + reason + "\\n";
            try { Kv.WriteAtomic(Path.Combine(RootDir, "receipts", id + ".kv"), receipt); }
            catch (Exception ex) { WriteError("receipt: " + ex.Message); }
        }

        private void WriteError(string message)`);
r('                sb.Append("trayKnown=0\\n");','                sb.Append("trayKnown=0\\n");\n                sb.Append("notificationState=").Append(DshWindow.NotificationState()).Append(\'\\n\');');
// Snapshot checks at enqueue time are not sufficient; recheck policy just before paint acknowledgement.
r('            WriteReceipt(card.Id, "shown", "");',`            string refusal = RenderRefusal(card.Message);
            if (refusal != "") { WriteReceipt(card.Id, "suppressed", refusal); Dismiss(card); return; }
            WriteReceipt(card.Id, "shown", "");`);
// Bind controls to the exact running instance, including lifecycle exit.
r('                        string type = Kv.Get(d, "type", "");',`                        if (Kv.Get(d, "instance", "") != instance) continue;
                        long deadline;
                        if (!long.TryParse(Kv.Get(d, "deadline", ""), out deadline) || deadline < DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()) continue;
                        string type = Kv.Get(d, "type", "");`);
r('            tickTimer.Stop();\n            pollTimer.Stop();', '            foreach (Card card in cards.ToList()) WriteEvent("closed", card.Id, card.SessionId, card.TaskId);\n            tickTimer.Stop();\n            pollTimer.Stop();');
writeFileSync(file,s);
