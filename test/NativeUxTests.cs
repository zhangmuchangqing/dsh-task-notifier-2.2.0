// C#5/.NET4 native control regression. Compile with production sources /main:DshNotify.NativeUxTests.
// Operates only this process's windows and a GUID runtime. Never changes cursor or foreground.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace DshNotify
{
    internal static class NativeUxTests
    {
        private static Host host;
        private static string root;
        private static int sequence;
        private static readonly List<string> passed = new List<string>();
        private static Dictionary<string, string> State() { return Kv.Parse(File.ReadAllText(Path.Combine(root, "state.kv"))); }
        private static string Field(string name) { string value; return State().TryGetValue(name, out value) ? value : ""; }
        private static void Assert(bool condition, string message) { if (!condition) throw new Exception(message); }
        private static void Wait(Func<bool> test, int ms)
        {
            Stopwatch watch = Stopwatch.StartNew();
            while (watch.ElapsedMilliseconds < ms) { Application.DoEvents(); if (test()) return; Thread.Sleep(10); }
            throw new Exception("Timed out after " + ms);
        }
        private static void Spin(int ms) { Stopwatch watch = Stopwatch.StartNew(); while (watch.ElapsedMilliseconds < ms) { Application.DoEvents(); Thread.Sleep(10); } }
        private static object Private(object target, string name) { return target.GetType().GetField(name, BindingFlags.Instance | BindingFlags.NonPublic).GetValue(target); }
        private static List<Card> Cards() { return (List<Card>)Private(host, "cards"); }
        private static void Config(string extra)
        {
            Kv.WriteAtomic(Path.Combine(root, "config.kv"), "width=380\ntheme=dark\nsound=0\npauseOnHover=0\nprocessName=dsh-native-ux-no-real-target\n" + extra);
            Control("type=reload\n"); Spin(140);
        }
        private static void Control(string text)
        {
            string envelope = "instance=" + Field("instance") + "\ndeadline=" + (Native.UtcNow() + 12000) + "\n";
            Kv.WriteAtomic(Path.Combine(root, "ctrl", (++sequence).ToString("D5") + ".kv"), envelope + text);
        }
        private static string Result(Card card, bool ok, string stage = "", string reason = "", string attempt = null, long? deadline = null)
        {
            return "type=action-result\nid=" + card.Id + "\naction=" + card.PendingAction
                + "\nattemptId=" + (attempt ?? card.PendingAttempt) + "\ndeadline=" + (deadline ?? card.ActionDeadline)
                + "\nok=" + (ok ? "1" : "0") + "\nstage=" + stage + "\nreason=" + reason + "\n";
        }
        private static List<Dictionary<string,string>> ActionEvents(string type, string attempt)
        {
            var matches = new List<Dictionary<string,string>>();
            foreach (string path in Directory.GetFiles(Path.Combine(root,"events"),"*.kv"))
            {
                var value = Kv.Parse(File.ReadAllText(path));
                if (Kv.Get(value,"type","") == type && Kv.Get(value,"attemptId","") == attempt) matches.Add(value);
            }
            return matches;
        }
        private static Card Add(string id, int duration)
        {
            host.Add(new NotifyMessage { Id=id, Key=id, Title="Isolated native test", Detail="Control verification", Meta="test only", SessionId="test-session", DurationMs=duration, Instance=Field("instance"), Deadline=Native.UtcNow()+15000, IsTest=true });
            Wait(delegate { return File.Exists(Path.Combine(root,"receipts",id+".kv")); }, 3000);
            return Cards().Find(delegate(Card c) { return c.Id == id; });
        }
        private static Dictionary<string,string> Receipt(string id) { return Kv.Parse(File.ReadAllText(Path.Combine(root,"receipts",id+".kv"))); }
        private static void Clear() { Control("type=clear\n"); Wait(delegate { return Cards().Count==0; }, 3000); }
        private static void Check(string name, Action action) { action(); passed.Add(name); Console.WriteLine("PASS " + name); }
        private static string SilentWave()
        {
            string cache=Path.Combine(root,"cache","sound"); Directory.CreateDirectory(cache);
            string file=Path.Combine(cache,"silence.wav");
            using(var w=new BinaryWriter(File.Create(file)))
            {
                w.Write(Encoding.ASCII.GetBytes("RIFF"));w.Write(36+1600);w.Write(Encoding.ASCII.GetBytes("WAVEfmt "));w.Write(16);w.Write((short)1);w.Write((short)1);w.Write(8000);w.Write(16000);w.Write((short)2);w.Write((short)16);w.Write(Encoding.ASCII.GetBytes("data"));w.Write(1600);w.Write(new byte[1600]);
            }
            return file;
        }
        [STAThread]
        public static int Main(string[] args)
        {
            root=Path.GetFullPath(Path.Combine("test-results","native-ux-controls-"+Guid.NewGuid().ToString("N")));
            Directory.CreateDirectory(root); try { Native.SetProcessDPIAware(); } catch (Exception) {} Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
            File.WriteAllText(Path.Combine(root,"config.kv"),"sound=0\npauseOnHover=0\nprocessName=dsh-native-ux-no-real-target\n");
            string failure="";
            try
            {
                host=new Host(root); Spin(150);
                Check("paint receipt survives control/config updates",delegate { Card c=Add("paint",0); Assert(c!=null&&Receipt("paint")["type"]=="shown","paint missing"); Assert(Field("protocol")==Program.ProtocolVersion.ToString(),"protocol changed"); });
                Check("borderless false and true affect real FormBorderStyle",delegate { Config("borderless=0\n");Assert(host.FormBorderStyle==FormBorderStyle.FixedSingle,"border missing");Config("borderless=1\n");Assert(host.FormBorderStyle==FormBorderStyle.None,"border remained"); });
                Check("live width theme opacity click settings update existing card",delegate {
                    Card c=Cards()[0];Config("width=500\ntheme=light\nopacity=0.82\nclickToOpen=0\n");
                    Assert(object.ReferenceEquals(c,Cards()[0]),"card recreated");Assert(Math.Abs(c.Width - Math.Min((int)(500 * host.UiScale), Screen.PrimaryScreen.WorkingArea.Width - (int)(40 * host.UiScale))) <= 20,"width not updated");Assert(c.BackColor==Theme.Card&&!Theme.Dark,"theme not updated");Assert(Math.Abs(host.Opacity-.82)<.01,"opacity wrong");Assert(!c.OpenEnabled&&c.Cursor==Cursors.Default,"click setting ignored");
                    c.GetType().GetMethod("OnClick",BindingFlags.Instance|BindingFlags.NonPublic).Invoke(c,new object[]{EventArgs.Empty}); Assert(c.PendingAction=="","disabled body click acted");
                });
                Check("navigation capability changes existing open label",delegate { Config("navigationSupported=1\n");Assert(((Button)Private(Cards()[0],"openBtn")).Text=="查看会话","navigation label missing");Config("navigationSupported=0\n");Assert(((Button)Private(Cards()[0],"openBtn")).Text=="打开 DSH","fallback label incorrect"); });
                Check("mute attempts require the exact instance, attempt, deadline, and stage", delegate {
                    Card card = Cards()[0];
                    Button mute = (Button)Private(card,"muteBtn");
                    mute.PerformClick();
                    string first = card.PendingAttempt;
                    long firstDeadline = card.ActionDeadline;
                    Guid parsed;
                    Assert(Guid.TryParseExact(first,"N",out parsed) && first == parsed.ToString("N"),"invalid attempt token");
                    Assert(firstDeadline > Native.UtcNow() && !card.MuteEnabled,"mute did not enter pending");
                    mute.PerformClick();
                    Assert(ActionEvents("mute-request",first).Count == 1,"duplicate click published another request");
                    Control(Result(card,true,"mute-committed") + "instance=stale\n");
                    Control(Result(card,true,"mute-committed",deadline:firstDeadline+1));
                    Control(Result(card,true,"navigation-submitted"));
                    Spin(300);
                    Assert(card.PendingAttempt == first && ActionEvents("action-applied",first).Count == 0,"invalid result applied");
                    Control(Result(card,false,reason:"save-denied"));
                    Wait(delegate { return card.PendingAction == ""; },2000);
                    Assert(card.MuteEnabled && card.Feedback.Contains("save-denied"),"failure feedback missing");
                    var refused = ActionEvents("action-applied",first);
                    Assert(refused.Count == 1 && refused[0]["ok"] == "0" && refused[0]["deadline"] == firstDeadline.ToString(),"missing failure acknowledgement");
                    mute.PerformClick();
                    string second = card.PendingAttempt;
                    Assert(second != first && second.Length == 32,"retry reused attempt");
                    Control(Result(card,true,"mute-committed",attempt:first));
                    Spin(180);
                    Assert(card.PendingAttempt == second,"old attempt affected retry");
                    string accepted = Result(card,true,"mute-committed");
                    Control(accepted);
                    Wait(delegate { return card.PendingAction == ""; },2000);
                    Assert(!card.MuteEnabled && card.Feedback.Contains("已静音"),"success feedback missing");
                    Control(accepted);
                    Wait(delegate { return ActionEvents("action-applied",second).Count == 2; },2000);
                    var acknowledgements = ActionEvents("action-applied",second);
                    Assert(acknowledgements[0]["ts"] == acknowledgements[1]["ts"] && acknowledgements[0]["stage"] == "mute-committed","duplicate result changed acknowledgement");
                });
                Check("without a trusted window binding the open affordance is disabled, not failing", delegate {
                    Config("clickToOpen=1\n");
                    Card card = Cards()[0];
                    Assert(!card.OpenEnabled,"open must be disabled while no trusted Profile-window binding exists");
                    ((Button)Private(card,"openBtn")).PerformClick();
                    Spin(200);
                    Assert(Cards().Contains(card),"card must survive a disabled open click");
                    Assert(card.PendingAction == "","disabled open must not start an attempt");
                });
                Check("programmatic RaiseOpen still fails closed with visible feedback and an audit event", delegate {
                    Card card = Cards()[0];
                    Assert(card.BeginAction("open"),"cannot start open attempt");
                    string attempt = card.PendingAttempt;
                    host.RaiseOpen(card);
                    Wait(delegate { return card.PendingAction == ""; },2000);
                    Assert(Cards().Contains(card),"refused open removed card");
                    Assert(card.Feedback.Contains("无法验证目标窗口归属"),"open refusal feedback missing");
                    Assert(ActionEvents("open-failed",attempt).Count == 1,"open-failed audit event must be bound to the attempt");
                });
                Check("navigation result closes only a matching attempt", delegate {
                    Card card = Cards()[0];
                    Assert(card.BeginAction("open"),"cannot start open attempt");
                    Control(Result(card,false,reason:"no-client"));
                    Wait(delegate { return card.PendingAction == ""; },2000);
                    Assert(Cards().Contains(card),"failed open removed card");
                    Assert(card.BeginAction("open"),"cannot retry open attempt");
                    string attempt = card.PendingAttempt;
                    Control(Result(card,true,"navigation-submitted"));
                    Wait(delegate { return Cards().Count == 0; },2000);
                    var applied = ActionEvents("action-applied",attempt);
                    Assert(applied.Count == 1 && applied[0]["stage"] == "navigation-submitted","navigation acknowledgement missing");
                });
                Check("button hover pauses and live pauseOnHover false resumes",delegate {
                    Config("pauseOnHover=1\n");Card c=Add("hover",1500);
                    ((System.Windows.Forms.Timer)Private(host,"tickTimer")).Stop();
                    typeof(Control).GetMethod("OnMouseEnter",BindingFlags.Instance|BindingFlags.NonPublic).Invoke((Button)Private(c,"muteBtn"),new object[]{EventArgs.Empty});
                    Assert(c.Hovering&&c.Paused,"button hover not paused");int left=c.RemainingMs;Spin(160);Assert(c.RemainingMs==left,"paused countdown changed");
                    Config("pauseOnHover=0\n");Assert(!c.Paused,"paused forever after config");((System.Windows.Forms.Timer)Private(host,"tickTimer")).Start();Wait(delegate{return !Cards().Contains(c);},2500);
                });
                Check("sticky stack is not displaced by success or other overflow",delegate {
                    Config("stackLimit=2\n");Add("sticky-a",0);Add("sticky-b",0);Card c=Add("overflow",1000);Assert(c==null,"overflow rendered");Assert(Receipt("overflow")["type"]=="suppressed"&&Receipt("overflow")["reason"]=="stack-full-sticky","overflow result wrong");Assert(Cards()[0].Id=="sticky-a"&&Cards()[1].Id=="sticky-b","sticky displaced");
                });
                Check("lower stack limit retains existing sticky confirmations",delegate { Config("stackLimit=1\n");Assert(Cards().Count==2,"config discarded sticky");Add("shrink-overflow",1500);Assert(Receipt("shrink-overflow")["reason"]=="stack-full-sticky"&&Cards().Count==2,"shrink overflow replaced sticky"); });
                Check("clear-all button closes entire stack with closed events",delegate { Button clear=(Button)Private(host,"clearAll");Assert(clear.Visible,"button hidden");using(var image=new Bitmap(host.Width,host.Height)){host.DrawToBitmap(image,new Rectangle(Point.Empty,host.Size));image.Save(Path.Combine(root,"stack-own-window.png"),System.Drawing.Imaging.ImageFormat.Png);}clear.PerformClick();Assert(Cards().Count==0&&!host.Visible,"not cleared"); });
                Check("primary WorkArea clamp holds all positions and tall stack",delegate {
                    Config("stackLimit=5\nwidth=560\n");for(int i=0;i<5;i++)Add("tall-"+i,0);
                    foreach(string position in new string[]{"top-left","top-right","bottom-left","bottom-right"})
                    {Config("stackLimit=5\nwidth=560\nborderless=0\nposition="+position+"\n");Assert(Screen.PrimaryScreen.WorkingArea.Contains(host.Bounds),"out of WorkArea at "+position);}
                    Assert(((Panel)Private(host,"cardSurface")).AutoScroll,"tall stack cannot scroll");Clear();
                });
                Check("sound-only valid WAV returns playedAt not shown",delegate {
                    string wave=SilentWave();Control("type=play-sound\nid=audio\nsoundFile="+Kv.Escape(wave)+"\nforce=1\n");Wait(delegate{return File.Exists(Path.Combine(root,"receipts","audio.kv"));},3000);var r=Receipt("audio");Assert(r["type"]=="played"&&r.ContainsKey("playedAt")&&!r.ContainsKey("shownAt"),"not played receipt");Assert(Field("soundStarts")=="1"&&Cards().Count==0,"audio created card or did not invoke");
                });
                Check("silent unknown and outside-cache sound never call playback",delegate {
                    int n=0;foreach(string payload in new string[]{"systemSound=silent\n","systemSound=unknown\n","soundFile="+Kv.Escape(Path.Combine(root,"outside.wav"))+"\n"})
                    {string id="no-sound-"+(++n);Control("type=play-sound\nid="+id+"\nforce=1\n"+payload);Wait(delegate{return File.Exists(Path.Combine(root,"receipts",id+".kv"));},2000);Assert(Receipt(id)["type"]=="failed","bad source accepted");}
                    Assert(Field("soundStarts")=="1","unexpected sound call");
                });
                Check("sound controls reject stale instance and expired deadline",delegate {
                    Control("type=play-sound\nid=stale-sound\ninstance=stale\nforce=1\nsystemSound=success\n");Control("type=play-sound\nid=expired-sound\ndeadline=1\nforce=1\nsystemSound=success\n");Spin(300);Assert(!File.Exists(Path.Combine(root,"receipts","stale-sound.kv"))&&!File.Exists(Path.Combine(root,"receipts","expired-sound.kv")),"stale command accepted");Assert(Field("soundStarts")=="1","stale sound invoked");
                });
                Check("disabled live config suppresses queued non-test messages",delegate {
                    Config("enabled=0\n");var m=new NotifyMessage { Id="disabled-note",Key="disabled-note",Title="Must not show",Instance=Field("instance"),Deadline=Native.UtcNow()+12000,TriggerMode="always",RespectQuiet=false };
                    host.Add(m);Assert(Cards().Count==0&&Receipt(m.Id)["reason"]=="disabled","disabled queue rendered");
                    Control("type=play-sound\nid=disabled-sound\nsoundFile="+Kv.Escape(SilentWave())+"\nforce=0\n");Wait(delegate{return File.Exists(Path.Combine(root,"receipts","disabled-sound.kv"));},2000);Assert(Receipt("disabled-sound")["reason"]=="disabled","disabled audio called");
                });
                Check("visible card uses configured opacity and samples the motion preference", delegate {
                    Config("");
                    Add("motion",0);
                    Assert(host.Visible && Math.Abs(host.Opacity-.97)<.01,"visible opacity is incorrect");
                    Assert(Field("reducedMotion") == (Native.ReducedMotion() ? "1" : "0"),"OS motion setting was ignored");
                    Clear();
                });
                Check("expired attempt restores controls and ignores late success", delegate {
                    Card card = Add("timeout",600);
                    Assert(card.BeginAction("mute"),"cannot start mute attempt");
                    string attempt = card.PendingAttempt;
                    string lateSuccess = Result(card,true,"mute-committed");
                    Wait(delegate { return card.PendingAction == ""; },12000);
                    Assert(Cards().Contains(card) && card.MuteEnabled && card.Feedback.Contains("超时"),"timeout did not restore controls");
                    Assert(ActionEvents("action-expired",attempt).Count == 1,"missing expiry event");
                    Control(lateSuccess);
                    Spin(200);
                    Assert(card.MuteEnabled && ActionEvents("action-applied",attempt).Count == 0,"late result applied");
                    Clear();
                });
            }
            catch(Exception ex){failure=ex.ToString();Console.Error.WriteLine(failure);}
            finally
            {
                if(host!=null){host.Close();host.Dispose();}
                var report=new StringBuilder("Native UX control regression\nRoot: "+root+"\nPassed: "+passed.Count+"\n");foreach(string item in passed)report.Append("PASS ").Append(item).Append('\n');if(failure.Length>0)report.Append("FAIL ").Append(failure);
                report.Append("\nLimits: no human-attention/audio-heard claim; button hover is targeted event dispatch, no user cursor moved; no actual session-navigation or focus-success test; single current Windows/DPI/display topology; no OS reduced-motion setting mutation; playback uses zero-amplitude PCM WAV.\n");
                File.WriteAllText(Path.Combine(root,"report.txt"),report.ToString());Console.WriteLine("Report: "+Path.Combine(root,"report.txt"));
            }
            return failure.Length==0?0:1;
        }
    }
}
