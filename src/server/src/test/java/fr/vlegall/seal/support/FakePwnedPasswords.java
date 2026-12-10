package fr.vlegall.seal.support;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Faux service Pwned Passwords sur 127.0.0.1 (AUTH-12) : il garde chaque requête reçue, rend les suffixes des mots de
 * passe déclarés compromis, ou tombe en panne (503) ou tarde à répondre, selon le test.
 */
public final class FakePwnedPasswords implements AutoCloseable {

    /** Ce que le serveur a reçu : la ligne de requête et le corps. */
    public record Received(String method, String uri, int bodyLength) {}

    private final HttpServer server;
    private final List<Received> received = new CopyOnWriteArrayList<>();
    private final Set<String> compromised = ConcurrentHashMap.newKeySet();
    private volatile int status = 200;
    private volatile Duration delay = Duration.ZERO;

    private FakePwnedPasswords(HttpServer server) {
        this.server = server;
    }

    public static FakePwnedPasswords start() throws IOException {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        FakePwnedPasswords fake = new FakePwnedPasswords(server);
        server.createContext("/", exchange -> {
            byte[] body = exchange.getRequestBody().readAllBytes();
            fake.received.add(new Received(
                    exchange.getRequestMethod(), exchange.getRequestURI().toString(), body.length));
            try {
                Thread.sleep(fake.delay.toMillis());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            String path = exchange.getRequestURI().getPath();
            String prefix = path.substring(path.lastIndexOf('/') + 1);
            StringBuilder response = new StringBuilder("0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n");
            for (String hash : fake.compromised) {
                if (hash.startsWith(prefix)) {
                    response.append(hash.substring(5)).append(":42\r\n");
                }
            }
            byte[] bytes = response.toString().getBytes(StandardCharsets.US_ASCII);
            exchange.sendResponseHeaders(fake.status, bytes.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(bytes);
            }
        });
        server.start();
        return fake;
    }

    /** Adresse à donner à {@code seal.compromised-passwords.url}. */
    public String url() {
        return "http://127.0.0.1:" + server.getAddress().getPort() + "/range/";
    }

    public static String sha1(String password) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-1").digest(password.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest).toUpperCase(Locale.ROOT);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public void compromise(String password) {
        compromised.add(sha1(password));
    }

    public void failWith(int status) {
        this.status = status;
    }

    public void delay(Duration delay) {
        this.delay = delay;
    }

    public List<Received> received() {
        return List.copyOf(received);
    }

    public void reset() {
        received.clear();
        compromised.clear();
        status = 200;
        delay = Duration.ZERO;
    }

    @Override
    public void close() {
        server.stop(0);
    }
}
