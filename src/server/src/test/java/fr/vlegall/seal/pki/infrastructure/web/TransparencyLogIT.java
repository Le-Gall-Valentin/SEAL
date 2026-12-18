package fr.vlegall.seal.pki.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.TestcontainersConfiguration;
import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.crypto.Canonical;
import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.keys.infrastructure.web.KeysTestClient;
import fr.vlegall.seal.pki.domain.port.out.AuthoritySigner;
import fr.vlegall.seal.pki.domain.port.out.TransparencyLogAppender;
import fr.vlegall.seal.pki.domain.port.out.TransparencyLogReader;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.MerkleProofs;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TotpAccount;
import jakarta.servlet.http.Cookie;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

/** KEY-15, ADR 0059, PROTOCOL.md section 13 : journal de transparence, servi et vérifié comme le fait le client. */
@SealIntegrationTest
class TransparencyLogIT {

    private static final String STH = "/api/v1/pki/log/sth";
    private static final String INCLUSION = "/api/v1/pki/log/inclusion";
    private static final String CONSISTENCY = "/api/v1/pki/log/consistency";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final List<String> ROUTES =
            List.of(STH, INCLUSION + "?serial=AAAAAAAAAAAAAAAAAAAAAA&treeSize=1", CONSISTENCY + "?from=1&to=2");

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private AuthoritySigner authority;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private TransparencyLogReader log;

    @Autowired
    private TransparencyLogAppender appender;

    @Autowired
    private TestcontainersConfiguration.OwnerJdbc owner;

    @Autowired
    private MutableClock clock;

    @Autowired
    private TransactionTemplate transactions;

    @AfterEach
    void reset() {
        mail.reset();
    }

    private ResultActions read(KeysTestClient account, String uri) throws Exception {
        return mvc.perform(account.client.from(get(uri)).cookie(account.session));
    }

    private JsonNode sth(KeysTestClient account) throws Exception {
        return AuthClient.body(read(account, STH).andExpect(status().isOk()).andReturn());
    }

    private static List<byte[]> bytes(JsonNode array) {
        List<byte[]> values = new ArrayList<>();
        array.forEach(value -> values.add(Base64Url.decode(value.asString())));
        return values;
    }

    private byte[] certBytes(byte[] serial) {
        return jdbc.sql("SELECT cert_bytes FROM identity_certificates WHERE serial = :serial")
                .param("serial", serial)
                .query(byte[].class)
                .single();
    }

    @Test
    @DisplayName("KEY-15, QA-05 : 401 sans session, 403 pour une session au courriel non vérifié, sur les trois routes")
    void key15RequiresAFullSession() throws Exception {
        for (String uri : ROUTES) {
            mvc.perform(get(uri))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        }
        AuthClient client = new AuthClient(mvc, mail);
        String name = TestAccount.name("tl_unv");
        AuthClient.Registered pending = client.register(name + "@exemple.ca", name);
        for (String uri : ROUTES) {
            mvc.perform(client.from(get(uri)).cookie(pending.session()))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        }
    }

    @Test
    @DisplayName(
            "KEY-15, AUTH-24 : 403 MFA_REQUIRED pour une session qui n'a que le mot de passe, sur les trois routes")
    void key15RequiresTheSecondFactor() throws Exception {
        TestAccount account = TotpAccount.enable(mvc, TestAccount.fresh(mvc, mail, "tl_mfa"), clock)
                .account();
        Cookie half = AuthClient.sessionOf(mvc.perform(account.client.unsafe(
                        post("/api/v1/auth/login"),
                        null,
                        Map.of("login", account.username, "password", AuthClient.PASSWORD)))
                .andExpect(status().isNoContent())
                .andReturn());
        for (String uri : ROUTES) {
            mvc.perform(account.client.from(get(uri)).cookie(half))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("MFA_REQUIRED"));
        }
    }

    @Test
    @DisplayName("KEY-15 : la tête est signée par l'Autorité, et le certificat publié y figure, preuve vérifiée")
    void key15PublishedCertificateIsInTheSignedTree() throws Exception {
        KeysTestClient account = KeysTestClient.account(mvc, mail, "tl_inc");
        byte[] serial = account.publishIdentity();

        JsonNode head = sth(account);
        long size = head.get("treeSize").asLong();
        byte[] root = Base64Url.decode(head.get("rootHash").asString());
        byte[] signed = Canonical.struct(
                "SEAL-sth-v1",
                Canonical.u64(size),
                Canonical.bytes(root),
                Canonical.u64(Instant.parse(head.get("timestamp").asString()).toEpochMilli()));
        assertThat(Ed25519.verify(
                        authority.key().publicKey(),
                        signed,
                        Base64Url.decode(head.get("signature").asString())))
                .isTrue();

        JsonNode proof =
                AuthClient.body(read(account, INCLUSION + "?serial=" + Base64Url.encode(serial) + "&treeSize=" + size)
                        .andExpect(status().isOk())
                        .andReturn());
        assertThat(proof.get("treeSize").asLong()).isEqualTo(size);
        assertThat(MerkleProofs.inclusion(
                        MerkleProofs.leaf(certBytes(serial)),
                        proof.get("leafIndex").asLong(),
                        size,
                        bytes(proof.get("path")),
                        root))
                .isTrue();
    }

    @Test
    @DisplayName("KEY-15 : l'arbre grandit en prolongeant l'ancien, preuve de cohérence vérifiée")
    void key15TreeGrowsConsistently() throws Exception {
        KeysTestClient first = KeysTestClient.account(mvc, mail, "tl_c1");
        first.publishIdentity();
        JsonNode before = sth(first);
        KeysTestClient second = KeysTestClient.account(mvc, mail, "tl_c2");
        second.publishIdentity();
        JsonNode after = sth(first);
        long from = before.get("treeSize").asLong();
        long to = after.get("treeSize").asLong();
        assertThat(to).isGreaterThan(from);

        JsonNode proof = AuthClient.body(read(first, CONSISTENCY + "?from=" + from + "&to=" + to)
                .andExpect(status().isOk())
                .andReturn());

        assertThat(MerkleProofs.consistency(
                        from,
                        to,
                        Base64Url.decode(before.get("rootHash").asString()),
                        Base64Url.decode(after.get("rootHash").asString()),
                        bytes(proof.get("proof"))))
                .isTrue();
    }

    @Test
    @DisplayName("KEY-15 : 400 pour des tailles incohérentes ou un numéro mal formé, 404 hors de l'arbre demandé")
    void key15RejectsIncoherentRequests() throws Exception {
        KeysTestClient.account(mvc, mail, "tl_err0").publishIdentity();
        KeysTestClient account = KeysTestClient.account(mvc, mail, "tl_err");
        byte[] serial = account.publishIdentity();
        long size = sth(account).get("treeSize").asLong();
        String known = Base64Url.encode(serial);
        for (String query : List.of(
                INCLUSION + "?serial=" + known + "&treeSize=0",
                INCLUSION + "?serial=" + known + "&treeSize=" + (size + 1),
                INCLUSION + "?serial=pas*base64&treeSize=1",
                INCLUSION + "?serial=" + Base64Url.encode(new byte[15]) + "&treeSize=1",
                INCLUSION + "?serial=" + Base64Url.encode(new byte[17]) + "&treeSize=1",
                INCLUSION + "?serial=" + known + "&treeSize=-1",
                INCLUSION + "?serial=" + known + "&treeSize=99999999999999999999",
                INCLUSION + "?serial=" + known + "&treeSize=deux",
                INCLUSION + "?serial=" + known,
                INCLUSION + "?treeSize=1",
                CONSISTENCY + "?from=-1&to=1",
                CONSISTENCY + "?from=1",
                CONSISTENCY + "?from=0&to=1",
                CONSISTENCY + "?from=1&to=1",
                CONSISTENCY + "?from=2&to=1",
                CONSISTENCY + "?from=1&to=" + (size + 1))) {
            read(account, query)
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
        read(account, INCLUSION + "?serial=" + Base64Url.encode(new byte[16]) + "&treeSize=" + size)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        // Un compte publié avant celui-ci : sa feuille n'est jamais la première.
        long index = log.indexOf(serial).orElseThrow();
        assertThat(index).isPositive();
        read(account, INCLUSION + "?serial=" + known + "&treeSize=" + index)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    @DisplayName("KEY-15, ADR 0059 (décision 12) : un journal troué en base n'est ni signé ni prouvé, 500 sans tête")
    void key15GapInTheLogIsRefused() throws Exception {
        KeysTestClient first = KeysTestClient.account(mvc, mail, "tl_gap1");
        byte[] removed = first.publishIdentity();
        KeysTestClient second = KeysTestClient.account(mvc, mail, "tl_gap2");
        byte[] kept = second.publishIdentity();
        long size = sth(second).get("treeSize").asLong();
        Map<String, Object> row = owner.jdbc()
                .sql("SELECT leaf_index, leaf_hash, appended_at FROM transparency_log WHERE serial = :serial")
                .param("serial", removed)
                .query()
                .singleRow();
        owner.jdbc()
                .sql("DELETE FROM transparency_log WHERE serial = :serial")
                .param("serial", removed)
                .update();
        try {
            for (String uri : List.of(
                    STH,
                    INCLUSION + "?serial=" + Base64Url.encode(kept) + "&treeSize=" + (size - 1),
                    CONSISTENCY + "?from=1&to=" + (size - 1))) {
                read(second, uri)
                        .andExpect(status().isInternalServerError())
                        .andExpect(jsonPath("$.code").value("INTERNAL_ERROR"))
                        .andExpect(jsonPath("$.signature").doesNotExist());
            }
        } finally {
            owner.jdbc()
                    .sql("INSERT INTO transparency_log (leaf_index, serial, leaf_hash, appended_at)"
                            + " VALUES (:index, :serial, :hash, :at)")
                    .param("index", row.get("leaf_index"))
                    .param("serial", removed)
                    .param("hash", row.get("leaf_hash"))
                    .param("at", row.get("appended_at"))
                    .update();
        }
        read(second, STH).andExpect(status().isOk());
    }

    @Test
    @DisplayName("KEY-15 : vingt ajouts simultanés prennent vingt index contigus, sans trou ni doublon")
    void key15ConcurrentAppendsStayContiguous() throws Exception {
        TestAccount owner = TestAccount.fresh(mvc, mail, "tl_par");
        List<byte[]> serials = new ArrayList<>();
        for (int i = 0; i < 20; i++) {
            byte[] sixteen = new byte[16];
            RANDOM.nextBytes(sixteen);
            serials.add(sixteen);
            jdbc.sql("INSERT INTO identity_certificates"
                            + " (serial, user_id, ik_public, not_before, not_after, cert_bytes, signature, revoked_at,"
                            + " revocation_reason)"
                            + " VALUES (:serial, :user, :ik, :at, :at, :cert, :sig, :at, 4)")
                    .param("serial", sixteen)
                    .param("user", owner.id)
                    .param("ik", new byte[32])
                    .param("at", Timestamp.from(Instant.now()))
                    .param("cert", sixteen)
                    .param("sig", new byte[64])
                    .update();
        }
        long before = log.size();
        ExecutorService pool = Executors.newFixedThreadPool(8);
        try {
            List<Callable<Long>> appends = serials.stream()
                    .<Callable<Long>>map(serial -> () -> transactions.execute(
                            status -> appender.record(serial, MerkleProofs.leaf(serial), Instant.now())))
                    .toList();
            List<Long> indexes = new ArrayList<>();
            for (Future<Long> result : pool.invokeAll(appends)) {
                indexes.add(result.get());
            }
            assertThat(indexes).doesNotHaveDuplicates().allMatch(index -> index >= before);
        } finally {
            pool.shutdown();
        }
        long after = log.size();
        assertThat(jdbc.sql("SELECT max(leaf_index) + 1 FROM transparency_log")
                        .query(Long.class)
                        .single())
                .isEqualTo(after);
        assertThat(after - before).isGreaterThanOrEqualTo(20);
    }
}
