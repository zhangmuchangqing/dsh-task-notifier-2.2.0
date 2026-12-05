import {readFileSync,writeFileSync} from 'node:fs';
const file=new URL('../host/NotifierHost.cs',import.meta.url);
let s=readFileSync(file,'utf8');
function replace(a,b){if(s.split(a).length!==2)throw Error('Patch mismatch: '+a.slice(0,120));s=s.replace(a,b);}
const begin=s.indexOf('    // ------------------------------------------------------- DSH 主窗口定位');
const end=s.indexOf('    // ------------------------------------------------------------- 主题',begin);
if(begin<0||end<0)throw Error('Window class markers absent');
s=s.slice(0,begin)+s.slice(end);
replace('                if (pn.Length > 0) DshWindow.ProcessName = pn;','                if (pn.Length > 0) DshWindow.ProcessName = pn;\n                DshWindow.TargetPid = Kv.GetInt(d, "targetPid", 0);');
replace('                sb.Append("dshProcess=").Append(DshWindow.ProcessName).Append(\'\\n\');',`                var sample = DshWindow.Sample();
                sb.Append("dshProcess=").Append(DshWindow.ProcessName).Append('\n');
                sb.Append("windowMode=").Append(sample.Mode).Append('\n');
                sb.Append("windowKnown=").Append(sample.Known ? "1" : "0").Append('\n');
                sb.Append("trayKnown=0\\n");
                sb.Append("sampleMs=").Append(sample.SampleMs).Append('\n');
                sb.Append("updatedAt=").Append(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()).Append('\n');
                sb.Append("protocol=2\\n");
                sb.Append("root=").Append(Kv.Escape(RootDir)).Append('\n');
                sb.Append("instance=").Append(instance).Append('\n');`.replaceAll("Append('\n')","Append('\\n')"));
replace('        private long lastActive;','        private readonly string instance = Guid.NewGuid().ToString("N");\n        private long lastActive;');
// Scope state writes to one atomic replacement instead of delete-then-move gaps.
replace(`            string tmp = path + ".tmp";
            File.WriteAllText(tmp, text, new UTF8Encoding(false));
            try
            {
                if (File.Exists(path)) File.Delete(path);
                File.Move(tmp, path);
            }
            catch
            {
                try { File.Copy(tmp, path, true); File.Delete(tmp); } catch { }
            }`,`            string tmp = path + ".tmp-" + Guid.NewGuid().ToString("N");
            try
            {
                File.WriteAllText(tmp, text, new UTF8Encoding(false));
                if (File.Exists(path)) File.Replace(tmp, path, null);
                else File.Move(tmp, path);
            }
            finally { if (File.Exists(tmp)) File.Delete(tmp); }`);
replace('            try { UiScale = CreateGraphics().DpiX / 96.0; }','            try { using (var graphics = CreateGraphics()) UiScale = graphics.DpiX / 96.0; }');
replace('            config = HostConfig.Load(configPath);\n            Theme.Dark = ResolveDark();\n\n            try', '            AutoScaleMode = AutoScaleMode.None;\n            config = HostConfig.Load(configPath);\n            Theme.Dark = ResolveDark();\n\n            try');
replace('            Theme.Dark = ResolveDark();\n            config = HostConfig.Load(configPath);','            config = HostConfig.Load(configPath);\n            Theme.Dark = ResolveDark();');
replace('            for (int i = cards.Count - 1; i >= 0; i--)   // 最新在底部','            for (int i = 0; i < cards.Count; i++)   // Oldest above, newest below');
replace('            WriteState();\n            lastActive = Native.Now();','            lastActive = Native.Now();');
replace('                PlaceEmpty();\n            }\n        }\n\n        public void RaiseOpen', '                PlaceEmpty();\n            }\n            WriteState();\n        }\n\n        public void RaiseOpen');
replace('            catch { }\n        }\n\n        private void TickAll()', '            catch (Exception ex) { WriteError("state: " + ex.ToString()); }\n        }\n\n        private void TickAll()');
writeFileSync(file,s);
