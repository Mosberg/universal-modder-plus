// AgentBridge: a JSON-lines socket on 127.0.0.1 that lets an outside agent (or a script, or a trained policy)
// observe the game and act in it without pixels. Off unless AGENT_BRIDGE_PORT is set (e.g. 7878) at launch.
//
//   echo '{"cmd":"ping"}' | ncat 127.0.0.1 7878        -> {"ok":true,"pong":true}
//
// Register commands with AgentBridge.On("observe", json => "{...}") and call AgentBridge.Pump() once per frame
// from the game's main thread, so every reply describes one consistent frame and game state is never touched
// from the socket thread. A line that doesn't start with '{' closes the connection, so a web page's HTTP
// request can't reach the commands. See skills/game-automation ("Agent bridge").
// Plain C# (no JSON library): builds on .NET Framework 3.5+ (old Unity Mono), .NET Standard 2.0 and .NET 6+.
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace {{ModName}}
{
    public static class AgentBridge
    {
        public delegate string Handler(string json);

        sealed class Job
        {
            public string Line;
            public string Reply;
            public readonly ManualResetEvent Done = new ManualResetEvent(false);
        }

        static readonly Dictionary<string, Handler> handlers = new Dictionary<string, Handler>();
        static readonly Queue<Job> inbox = new Queue<Job>();
        static TcpListener listener;
        static Action<string> log = delegate { };

        public static int Port
        {
            get
            {
                int p;
                return int.TryParse(Environment.GetEnvironmentVariable("AGENT_BRIDGE_PORT"), out p) ? p : 0;
            }
        }

        public static bool Running { get { return listener != null; } }

        /// <summary>Register a command. The handler runs on the main thread and returns one line of JSON.</summary>
        public static void On(string cmd, Handler handler) { handlers[cmd] = handler; }

        public static void Start(Action<string> logger)
        {
            if (logger != null) log = logger;
            On("ping", delegate { return "{\"ok\":true,\"pong\":true}"; });
            On("commands", delegate { return "{\"ok\":true,\"commands\":[\"" + string.Join("\",\"", new List<string>(handlers.Keys).ToArray()) + "\"]}"; });
            if (Port <= 0 || listener != null) return;
            listener = new TcpListener(IPAddress.Loopback, Port);
            listener.Start();
            new Thread(AcceptLoop) { IsBackground = true, Name = "AgentBridge" }.Start();
            log("agent bridge listening on 127.0.0.1:" + Port);
        }

        public static void Stop()
        {
            TcpListener l = listener;
            listener = null;
            if (l != null) l.Stop();
        }

        /// <summary>Answer queued requests. Call once per frame from the game's main thread.</summary>
        public static void Pump()
        {
            while (true)
            {
                Job job;
                lock (inbox)
                {
                    if (inbox.Count == 0) return;
                    job = inbox.Dequeue();
                }
                try { job.Reply = Dispatch(job.Line); }
                catch (Exception e) { job.Reply = Error(e.GetType().Name + ": " + e.Message); }
                job.Done.Set();
            }
        }

        static string Dispatch(string line)
        {
            string cmd = Arg(line, "cmd");
            if (cmd == null) return Error("missing \"cmd\"");
            Handler h;
            if (!handlers.TryGetValue(cmd, out h)) return Error("unknown cmd: " + cmd);
            return h(line);
        }

        /// <summary>A top-level string, number or bool value from a flat JSON object, as text; null if absent.</summary>
        public static string Arg(string json, string key)
        {
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*(\"((?:[^\"\\\\]|\\\\.)*)\"|[-0-9.eE+]+|true|false|null)");
            if (!m.Success) return null;
            return m.Groups[2].Success ? Regex.Unescape(m.Groups[2].Value) : m.Groups[1].Value;
        }

        public static string Error(string message)
        {
            return "{\"ok\":false,\"error\":\"" + Escape(message) + "\"}";
        }

        public static string Escape(string s)
        {
            var sb = new StringBuilder(s.Length + 8);
            foreach (char c in s)
            {
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < ' ') sb.Append("\\u").Append(((int)c).ToString("x4"));
                        else sb.Append(c);
                        break;
                }
            }
            return sb.ToString();
        }

        static void AcceptLoop()
        {
            while (listener != null)
            {
                TcpClient client;
                try { client = listener.AcceptTcpClient(); }
                catch (SocketException) { return; }
                catch (ObjectDisposedException) { return; }
                catch (InvalidOperationException) { return; }
                TcpClient c = client;
                new Thread(delegate () { Serve(c); }) { IsBackground = true, Name = "AgentBridge client" }.Start();
            }
        }

        static void Serve(TcpClient client)
        {
            try
            {
                using (client)
                using (NetworkStream s = client.GetStream())
                using (var r = new StreamReader(s, new UTF8Encoding(false)))
                using (var w = new StreamWriter(s, new UTF8Encoding(false)))
                {
                    w.AutoFlush = true;
                    string line;
                    while ((line = r.ReadLine()) != null)
                    {
                        line = line.Trim();
                        if (line.Length == 0) continue;
                        if (line[0] != '{') return;
                        var job = new Job { Line = line };
                        lock (inbox) inbox.Enqueue(job);
                        if (!job.Done.WaitOne(10000))
                        {
                            w.WriteLine(Error("timeout: the main thread did not call Pump() (paused, loading or minimized?)"));
                            continue;
                        }
                        w.WriteLine(job.Reply);
                    }
                }
            }
            catch (IOException) { }
            catch (ObjectDisposedException) { }
        }
    }
}
