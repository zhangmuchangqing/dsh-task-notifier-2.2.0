// dsh-notifier-host — protocol 4 control channel
//
// Protocol 3 carried every control message through a directory the owning user
// could write. Nothing proved who wrote a file, so a same-user process could
// stop the host or forge an action result. Protocol 4 moves the control plane
// onto a Windows named pipe with three independent checks performed by the
// server, not claimed by the client:
//
//   1. the pipe DACL only admits the creating user, SYSTEM and Administrators;
//   2. the client process SID read from the OS token must equal ours;
//   3. the client PID must be an ancestor of this process (the run-time that
//      launched the host), computed from the OS process table.
//
// Rejections are recorded in state.kv as counters so a client can audit them.
// The pipe is created with FILE_FLAG_FIRST_PIPE_INSTANCE and
// PIPE_REJECT_REMOTE_CLIENTS so a squatter cannot pre-create the endpoint and a
// remote client cannot connect.
//
// Frame format: 4-byte little-endian payload length, then UTF-8 key=value text
// (the same dialect the file transport used). Every request carries requestId
// and the server answers with control-ack requestId ok reason.

using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading;

namespace DshNotify
{
    internal sealed class PipeControl
    {
        private const uint PIPE_ACCESS_DUPLEX = 0x00000003;
        private const uint FILE_FLAG_FIRST_PIPE_INSTANCE = 0x00080000;
        private const uint PIPE_TYPE_BYTE = 0x00000000;
        private const uint PIPE_READMODE_BYTE = 0x00000000;
        private const uint PIPE_WAIT = 0x00000000;
        private const uint PIPE_REJECT_REMOTE_CLIENTS = 0x00000008;
        private const uint SDDL_REVISION_1 = 1;
        private const uint TOKEN_QUERY = 0x0008;
        private const int TokenUser = 1;
        private const uint TH32CS_SNAPPROCESS = 0x00000002;
        private const int MaxPayload = 65536;
        private const int MaxRequests = 64;

        [StructLayout(LayoutKind.Sequential)]
        private struct SECURITY_ATTRIBUTES { public int nLength; public IntPtr lpSecurityDescriptor; public bool bInheritHandle; }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct PROCESSENTRY32W
        {
            public uint dwSize;
            public uint cntUsage;
            public uint th32ProcessID;
            public IntPtr th32DefaultHeapID;
            public uint th32ModuleID;
            public uint cntThreads;
            public uint th32ParentProcessID;
            public int pcPriClassBase;
            public uint dwFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szExeFile;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct SID_AND_ATTRIBUTES { public IntPtr Sid; public uint Attributes; }

        [StructLayout(LayoutKind.Sequential)]
        private struct TOKEN_USER { public SID_AND_ATTRIBUTES User; }

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern IntPtr CreateNamedPipeW(string name, uint openMode, uint pipeMode, int maxInstances,
            int outBuffer, int inBuffer, int defaultTimeout, ref SECURITY_ATTRIBUTES security);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool ConnectNamedPipe(IntPtr pipe, IntPtr overlapped);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool DisconnectNamedPipe(IntPtr pipe);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr handle);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool ReadFile(IntPtr file, byte[] buffer, int count, out int read, IntPtr overlapped);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool WriteFile(IntPtr file, byte[] buffer, int count, out int written, IntPtr overlapped);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool GetNamedPipeClientProcessId(IntPtr pipe, out uint clientPid);

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool ConvertStringSecurityDescriptorToSecurityDescriptorW(string sddl, uint revision, out IntPtr descriptor, IntPtr size);

        [DllImport("advapi32.dll", SetLastError = true)]
        private static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);

        [DllImport("advapi32.dll", SetLastError = true)]
        private static extern bool GetTokenInformation(IntPtr token, int kind, IntPtr info, int length, out int needed);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool Process32FirstW(IntPtr snapshot, ref PROCESSENTRY32W entry);

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool Process32NextW(IntPtr snapshot, ref PROCESSENTRY32W entry);

        [DllImport("kernel32.dll")]
        private static extern void LocalFree(IntPtr handle);

        private sealed class Request
        {
            public Dictionary<string, string> Fields;
            public string RequestId;
            public IntPtr Pipe;
        }

        private readonly string pipeName;
        private readonly string sddl;
        private readonly string ownSid;
        private readonly uint selfPid;
        private readonly HashSet<uint> ancestors = new HashSet<uint>();
        private readonly Queue<Request> pending = new Queue<Request>();
        private readonly object gate = new object();
        private readonly object ackGate = new object();
        private IntPtr activePipe = IntPtr.Zero;
        private volatile bool stopping;
        private Thread thread;

        public long Connects;
        public long Rejected;
        public long LastRejectAt;
        public string LastRejectReason = "";
        public long Applied;
        public long AckWritten;
        private readonly Dictionary<IntPtr, Writer> writers = new Dictionary<IntPtr, Writer>();
        private readonly object outbox = new object();
        public string LastFault = "";

        public PipeControl(string root, string instance)
        {
            pipeName = @"\\.\pipe\dsh-notifier-v4-" + instance;
            ownSid = WindowsIdentity.GetCurrent().User.Value;
            selfPid = (uint)System.Diagnostics.Process.GetCurrentProcess().Id;
            // Only the owning user, SYSTEM and Administrators may connect. The
            // server still re-checks the client SID from its token afterwards.
            sddl = "D:P(A;;GA;;;" + ownSid + ")(A;;GA;;;SY)(A;;GA;;;BA)";
            ancestors = AncestorsOf(selfPid);
        }

        public string Name { get { return pipeName; } }

        public void Start()
        {
            thread = new Thread(Loop);
            thread.IsBackground = true;
            thread.Name = "dsh-notifier-control-pipe";
            thread.Start();
        }

        public void Stop()
        {
            stopping = true;
            try { if (activePipe != IntPtr.Zero) CloseHandle(activePipe); } catch { }
            try { if (thread != null) thread.Join(500); } catch { }
        }

        /// Takes one authenticated request, or false when the queue is empty.
        public bool TryTake(out Dictionary<string, string> fields, out string requestId, out IntPtr connection)
        {
            fields = null; requestId = null; connection = IntPtr.Zero;
            lock (gate)
            {
                if (pending.Count == 0) return false;
                Request r = pending.Dequeue();
                fields = r.Fields; requestId = r.RequestId; connection = r.Pipe;
                return true;
            }
        }

        /// Acknowledges the request on the connection that produced it.
        public int PendingCount { get { lock (gate) { return pending.Count; } } }

        public void Ack(IntPtr connection, string requestId, bool ok, string reason)
        {
            // Replies are queued to the writer thread that owns that connection. Writing
            // from the UI thread while the reader thread is blocked on ReadFile is not
            // reliable for byte-mode pipes, and a lost ack turns an applied mutation into
            // an unobservable one.
            try
            {
                StringBuilder sb = new StringBuilder();
                sb.Append("type=control-ack\n");
                sb.Append("requestId=").Append(Kv.Escape(requestId)).Append('\n');
                sb.Append("ok=").Append(ok ? "1" : "0").Append('\n');
                sb.Append("reason=").Append(Kv.Escape(reason ?? "")).Append('\n');
                lock (outbox)
                {
                    Writer writer;
                    if (!writers.TryGetValue(connection, out writer)) { LastFault = "ack:no-writer"; return; }
                    writer.Add(sb.ToString());
                }
            }
            catch (Exception ex) { LastFault = "ack: " + ex.GetType().Name; }
        }

        private sealed class Writer
        {
            private readonly Action<bool, string> report;
            private readonly IntPtr pipe;
            private readonly Queue<string> queue = new Queue<string>();
            private readonly object gate = new object();
            private volatile bool stopping;
            private readonly Thread thread;
            public Writer(IntPtr handle, Action<bool, string> report)
            {
                pipe = handle;
                this.report = report;
                thread = new Thread(Run);
                thread.IsBackground = true;
                thread.Name = "dsh-notifier-control-writer";
                thread.Start();
            }
            public void Add(string text) { lock (gate) { queue.Enqueue(text); Monitor.PulseAll(gate); } }
            public void Stop() { stopping = true; lock (gate) { Monitor.PulseAll(gate); } try { thread.Join(300); } catch { } }
            private void Run()
            {
                while (!stopping)
                {
                    string text;
                    lock (gate)
                    {
                        while (queue.Count == 0 && !stopping) Monitor.Wait(gate, 100);
                        if (queue.Count == 0) { if (stopping) return; continue; }
                        text = queue.Dequeue();
                    }
                    bool ok = WriteFrame(pipe, text);
                    int err = ok ? 0 : Marshal.GetLastWin32Error();
                    report(ok, ok ? "" : "ack-write-" + err);
                }
            }
        }

        private void Reject(string reason)
        {
            Console.Error.WriteLine("pipe:reject " + reason);
            lock (gate) { Rejected++; LastRejectAt = Native.UtcNow(); LastRejectReason = reason; }
        }

        private void Loop()
        {
            while (!stopping)
            {
                IntPtr pipe = CreateServer();
                Console.Error.WriteLine("pipe:create " + (pipe != IntPtr.Zero) + " fault=" + LastFault);
                if (pipe == IntPtr.Zero) { Thread.Sleep(250); continue; }
                try
                {
                    if (!ConnectNamedPipe(pipe, IntPtr.Zero))
                    {
                        uint err = (uint)Marshal.GetLastWin32Error();
                        if (err != 535) { LastFault = "connect-" + err; }
                    }
                    lock (ackGate) { activePipe = pipe; }
                    Console.Error.WriteLine("pipe:connected");
                    Connects++;
                    Serve(pipe);
                }
                catch (Exception ex) { LastFault = "serve: " + ex.GetType().Name; }
                finally
                {
                    lock (ackGate) { if (activePipe == pipe) activePipe = IntPtr.Zero; }
                    try { DisconnectNamedPipe(pipe); } catch { }
                    try { CloseHandle(pipe); } catch { }
                }
            }
        }

        private IntPtr CreateServer()
        {
            IntPtr descriptor = IntPtr.Zero;
            try
            {
                if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl, SDDL_REVISION_1, out descriptor, IntPtr.Zero))
                { LastFault = "sddl"; return IntPtr.Zero; }
                SECURITY_ATTRIBUTES sa = new SECURITY_ATTRIBUTES();
                sa.nLength = Marshal.SizeOf(typeof(SECURITY_ATTRIBUTES));
                sa.lpSecurityDescriptor = descriptor;
                sa.bInheritHandle = false;
                IntPtr pipe = CreateNamedPipeW(pipeName,
                    PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
                    PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
                    1, MaxPayload, MaxPayload, 0, ref sa);
                if (pipe == IntPtr.Zero) LastFault = "create-" + Marshal.GetLastWin32Error();
                return pipe;
            }
            catch (Exception ex) { LastFault = "create: " + ex.GetType().Name; return IntPtr.Zero; }
            finally { if (descriptor != IntPtr.Zero) LocalFree(descriptor); }
        }

        private void Serve(IntPtr pipe)
        {
            Writer writer = new Writer(pipe, delegate(bool ok, string fault) { if (ok) Interlocked.Increment(ref AckWritten); else LastFault = fault; });
            lock (outbox) { writers[pipe] = writer; }
            try { ServeInner(pipe); }
            finally
            {
                writer.Stop();
                lock (outbox) { writers.Remove(pipe); }
            }
        }

        private void ServeInner(IntPtr pipe)
        {
            Dictionary<string, string> hello = ReadFrame(pipe);
            if (hello == null) { Console.Error.WriteLine("pipe:no-hello fault=" + LastFault); Reject("no-hello"); return; }
            if (Kv.Get(hello, "type", "") != "hello") { Reject("expected-hello"); return; }
            string protocol = Kv.Get(hello, "protocol", "");
            if (protocol != Program.ProtocolVersion.ToString()) { Reject("protocol-mismatch"); return; }

            uint clientPid;
            if (!GetNamedPipeClientProcessId(pipe, out clientPid) || clientPid == 0) { Reject("client-pid-unavailable"); return; }
            Console.Error.WriteLine("pipe:client pid=" + clientPid + " self=" + selfPid + " ancestors=" + string.Join(",", ancestors));
            string reason;
            if (!Authorize(clientPid, out reason)) { Reject(reason); return; }

            if (!WriteFrame(pipe, "type=hello-ok\nprotocol=" + Program.ProtocolVersion + "\npid=" + clientPid + "\ninstance=" + Program.HostInstanceForPipe + "\n"))
            { Reject("hello-write-failed"); return; }

            while (!stopping)
            {
                Dictionary<string, string> message = ReadFrame(pipe);
                if (message == null) return;
                if (Kv.Get(message, "type", "") == "") { Reject("missing-type"); return; }
                if (Kv.Get(message, "instance", "") != Program.HostInstanceForPipe) { Reject("instance-mismatch"); return; }
                string requestId = Kv.Get(message, "requestId", "");
                if (!SafeToken(requestId)) { Reject("request-id-invalid"); return; }
                lock (gate)
                {
                    if (pending.Count >= MaxRequests) { Reject("queue-full"); return; }
                    Request request = new Request();
                    request.Fields = message; request.RequestId = requestId; request.Pipe = pipe;
                    pending.Enqueue(request);
                    Console.Error.WriteLine("pipe:enqueue " + Kv.Get(message, "type", "") + " pending=" + pending.Count);
                }
            }
        }

        private static bool SafeToken(string value)
        {
            if (string.IsNullOrEmpty(value) || value.Length > 64) return false;
            foreach (char c in value) if (!(char.IsLetterOrDigit(c) || c == '-' || c == '_')) return false;
            return true;
        }

        private bool Authorize(uint clientPid, out string reason)
        {
            reason = "";
            if (clientPid == selfPid) { reason = "self-client"; return false; }
            if (!ancestors.Contains(clientPid)) { reason = "not-ancestor"; return false; }
            string sid = ProcessSid(clientPid);
            if (sid == null) { reason = "sid-unavailable"; return false; }
            if (!string.Equals(sid, ownSid, StringComparison.OrdinalIgnoreCase)) { reason = "sid-mismatch"; return false; }
            return true;
        }

        private static string ProcessSid(uint pid)
        {
            IntPtr process = OpenProcess(0x1000 /* PROCESS_QUERY_LIMITED_INFORMATION */, false, pid);
            if (process == IntPtr.Zero) return null;
            IntPtr token = IntPtr.Zero;
            try
            {
                if (!OpenProcessToken(process, TOKEN_QUERY, out token)) return null;
                int needed;
                if (!GetTokenInformation(token, TokenUser, IntPtr.Zero, 0, out needed) || needed <= 0)
                {
                    if (Marshal.GetLastWin32Error() != 122) return null;
                }
                IntPtr info = Marshal.AllocHGlobal(needed);
                try
                {
                    if (!GetTokenInformation(token, TokenUser, info, needed, out needed)) return null;
                    TOKEN_USER user = (TOKEN_USER)Marshal.PtrToStructure(info, typeof(TOKEN_USER));
                    return new SecurityIdentifier(user.User.Sid).Value;
                }
                finally { Marshal.FreeHGlobal(info); }
            }
            catch { return null; }
            finally
            {
                if (token != IntPtr.Zero) CloseHandle(token);
                CloseHandle(process);
            }
        }

        private static HashSet<uint> AncestorsOf(uint pid)
        {
            HashSet<uint> result = new HashSet<uint>();
            Dictionary<uint, uint> parents = Snapshot();
            uint current = pid;
            for (int i = 0; i < 32; i++)
            {
                uint parent;
                if (!parents.TryGetValue(current, out parent) || parent == 0 || parent == current) break;
                if (!result.Add(parent)) break;
                current = parent;
            }
            return result;
        }

        private static Dictionary<uint, uint> Snapshot()
        {
            Dictionary<uint, uint> map = new Dictionary<uint, uint>();
            IntPtr snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if (snap == IntPtr.Zero) return map;
            try
            {
                PROCESSENTRY32W entry = new PROCESSENTRY32W();
                entry.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32W));
                if (!Process32FirstW(snap, ref entry)) return map;
                do { map[entry.th32ProcessID] = entry.th32ParentProcessID; }
                while (Process32NextW(snap, ref entry));
            }
            finally { CloseHandle(snap); }
            return map;
        }

        private static Dictionary<string, string> ReadFrame(IntPtr pipe)
        {
            byte[] header = new byte[4];
            if (!ReadExact(pipe, header, 4)) return null;
            int length = BitConverter.ToInt32(header, 0);
            if (length <= 0 || length > MaxPayload) return null;
            byte[] payload = new byte[length];
            if (!ReadExact(pipe, payload, length)) return null;
            return Kv.Parse(Encoding.UTF8.GetString(payload));
        }

        private static bool ReadExact(IntPtr pipe, byte[] buffer, int count)
        {
            int offset = 0;
            while (offset < count)
            {
                // ReadFile always fills from the start of the buffer it is given, so a
                // partial read must be copied into a scratch window at the right offset.
                byte[] window = offset == 0 ? buffer : new byte[count - offset];
                int read;
                if (!ReadFile(pipe, window, window.Length, out read, IntPtr.Zero) || read <= 0) return false;
                if (offset > 0) Array.Copy(window, 0, buffer, offset, read);
                offset += read;
            }
            return true;
        }

        private static bool WriteFrame(IntPtr pipe, string text)
        {
            byte[] payload = Encoding.UTF8.GetBytes(text);
            if (payload.Length > MaxPayload) return false;
            byte[] framed = new byte[4 + payload.Length];
            Array.Copy(BitConverter.GetBytes(payload.Length), 0, framed, 0, 4);
            Array.Copy(payload, 0, framed, 4, payload.Length);
            int written;
            bool ok = WriteFile(pipe, framed, framed.Length, out written, IntPtr.Zero);
            if (!ok) Console.Error.WriteLine("pipe:writefail err=" + Marshal.GetLastWin32Error());
            return ok && written == framed.Length;
        }
    }
}
