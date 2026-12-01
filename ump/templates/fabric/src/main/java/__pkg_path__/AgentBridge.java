package {{java_pkg}};

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.*;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.regex.*;

/**
 * JSON-lines socket on 127.0.0.1 (AGENT_BRIDGE_PORT, off when unset) so an outside agent can observe and act.
 * Register commands with on(), call pump() from the game thread once per tick. Plain Java, no dependencies.
 */
public final class AgentBridge {
    private record Job(String line, CompletableFuture<String> reply) {}

    private static final Map<String, Function<String, String>> HANDLERS = new ConcurrentHashMap<>();
    private static final ConcurrentLinkedQueue<Job> INBOX = new ConcurrentLinkedQueue<>();
    private static volatile ServerSocket server;
    private static Consumer<String> log = s -> {};

    private AgentBridge() {}

    public static int port() {
        try { return Integer.parseInt(System.getenv().getOrDefault("AGENT_BRIDGE_PORT", "0")); }
        catch (NumberFormatException e) { return 0; }
    }

    public static void on(String cmd, Function<String, String> handler) { HANDLERS.put(cmd, handler); }

    public static synchronized void start(Consumer<String> logger) {
        if (logger != null) log = logger;
        on("ping", j -> "{\"ok\":true,\"pong\":true}");
        int port = port();
        if (port <= 0 || server != null) return;
        try {
            server = new ServerSocket(port, 4, InetAddress.getLoopbackAddress());
        } catch (IOException e) {
            log.accept("agent bridge: cannot listen on " + port + ": " + e);
            return;
        }
        Thread t = new Thread(AgentBridge::acceptLoop, "AgentBridge");
        t.setDaemon(true);
        t.start();
        log.accept("agent bridge listening on 127.0.0.1:" + port);
    }

    public static synchronized void stop() {
        try { if (server != null) server.close(); } catch (IOException ignored) {}
        server = null;
    }

    /** Answer queued requests; call from the game thread. */
    public static void pump() {
        Job job;
        while ((job = INBOX.poll()) != null) {
            String reply;
            try { reply = dispatch(job.line()); }
            catch (Exception e) { reply = error(e.getClass().getSimpleName() + ": " + e.getMessage()); }
            job.reply().complete(reply);
        }
    }

    private static String dispatch(String line) {
        String cmd = arg(line, "cmd");
        if (cmd == null) return error("missing \"cmd\"");
        Function<String, String> h = HANDLERS.get(cmd);
        return h == null ? error("unknown cmd: " + cmd) : h.apply(line);
    }

    /** A top-level string, number or bool value from a flat JSON object, as text; null if absent. */
    public static String arg(String json, String key) {
        Matcher m = Pattern.compile("\"" + Pattern.quote(key) + "\"\\s*:\\s*(\"((?:[^\"\\\\]|\\\\.)*)\"|[-0-9.eE+]+|true|false|null)").matcher(json);
        if (!m.find()) return null;
        return m.group(2) != null ? m.group(2).replace("\\\"", "\"").replace("\\\\", "\\") : m.group(1);
    }

    public static String error(String msg) { return "{\"ok\":false,\"error\":\"" + escape(msg) + "\"}"; }

    public static String escape(String s) {
        StringBuilder b = new StringBuilder();
        for (char c : String.valueOf(s).toCharArray()) {
            switch (c) {
                case '"' -> b.append("\\\"");
                case '\\' -> b.append("\\\\");
                case '\n' -> b.append("\\n");
                case '\r' -> b.append("\\r");
                case '\t' -> b.append("\\t");
                default -> { if (c < ' ') b.append(String.format("\\u%04x", (int) c)); else b.append(c); }
            }
        }
        return b.toString();
    }

    private static void acceptLoop() {
        while (server != null) {
            try {
                Socket s = server.accept();
                Thread t = new Thread(() -> serve(s), "AgentBridge client");
                t.setDaemon(true);
                t.start();
            } catch (IOException e) {
                return;
            }
        }
    }

    private static void serve(Socket s) {
        try (s;
             BufferedReader r = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8));
             PrintWriter w = new PrintWriter(new OutputStreamWriter(s.getOutputStream(), StandardCharsets.UTF_8), true)) {
            String line;
            while ((line = r.readLine()) != null) {
                line = line.trim();
                if (line.isEmpty()) continue;
                if (line.charAt(0) != '{') return; // an HTTP request from a web page: hang up
                Job job = new Job(line, new CompletableFuture<>());
                INBOX.add(job);
                try {
                    w.println(job.reply().get(10, TimeUnit.SECONDS));
                } catch (TimeoutException e) {
                    w.println(error("timeout: the game thread did not call pump() (no world loaded?)"));
                } catch (InterruptedException | ExecutionException e) {
                    return;
                }
            }
        } catch (IOException ignored) {
        }
    }
}
