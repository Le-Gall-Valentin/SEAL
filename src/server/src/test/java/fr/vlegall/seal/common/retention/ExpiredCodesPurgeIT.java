package fr.vlegall.seal.common.retention;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/**
 * DATA-06, ADR 0058 (décision 5) : la purge quotidienne efface les codes, liens et défis expirés depuis plus de 24
 * heures, dans les trois tables, sous le rôle limité {@code seal_app} de l'application.
 */
@SealIntegrationTest
class ExpiredCodesPurgeIT {

    private static final Instant NOW = Instant.parse("2026-12-17T03:00:00Z");
    private static final Instant LONG_EXPIRED = NOW.minus(Duration.ofHours(24)).minusSeconds(1);
    private static final Instant RECENTLY_EXPIRED =
            NOW.minus(Duration.ofHours(23)).minus(Duration.ofMinutes(59));
    private static final Instant LIVE = NOW.plus(Duration.ofMinutes(5));

    @Autowired
    private List<DailyPurge> purges;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private MutableClock clock;

    @AfterEach
    void reset() {
        mail.reset();
        clock.reset();
    }

    private UUID insertUser() {
        return jdbc.sql("INSERT INTO users (username, display_name) VALUES (?, 'Nom') RETURNING id")
                .param("purge." + UUID.randomUUID().toString().substring(0, 8))
                .query(UUID.class)
                .single();
    }

    private void insert(String table, UUID user, Instant expiresAt) {
        String sql = switch (table) {
            case "email_codes" ->
                "INSERT INTO email_codes (user_id, purpose, code_hash, expires_at)"
                        + " VALUES (:user, 'VERIFY_EMAIL', :hash, :expiresAt)";
            case "password_reset_tokens" ->
                "INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)"
                        + " VALUES (:user, :hash, :expiresAt)";
            case "key_challenges" ->
                "INSERT INTO key_challenges (user_id, challenge_hash, expires_at)"
                        + " VALUES (:user, :hash, :expiresAt)";
            default -> throw new IllegalArgumentException(table);
        };
        jdbc.sql(sql)
                .param("user", user)
                .param("hash", UUID.randomUUID().toString().getBytes(java.nio.charset.StandardCharsets.UTF_8))
                .param("expiresAt", OffsetDateTime.ofInstant(expiresAt, ZoneOffset.UTC))
                .update();
    }

    private List<Instant> remaining(String table, UUID user) {
        return jdbc
                .sql("SELECT expires_at FROM " + table + " WHERE user_id = ? ORDER BY expires_at")
                .param(user)
                .query(OffsetDateTime.class)
                .list()
                .stream()
                .map(OffsetDateTime::toInstant)
                .toList();
    }

    @Test
    @DisplayName("DATA-06 : seuls les codes, liens et défis expirés depuis plus de 24 heures sont purgés")
    void data06OnlyCodesExpiredForMoreThanADayArePurged() {
        // key_challenges ne garde qu'un défi par compte : un compte par ligne.
        for (String table : List.of("email_codes", "password_reset_tokens", "key_challenges")) {
            UUID old = insertUser();
            UUID recent = insertUser();
            UUID live = insertUser();
            insert(table, old, LONG_EXPIRED);
            insert(table, recent, RECENTLY_EXPIRED);
            insert(table, live, LIVE);

            purges.forEach(purge -> purge.purge(NOW));

            assertThat(remaining(table, old))
                    .as(table + " : expiré depuis plus de 24 h")
                    .isEmpty();
            assertThat(remaining(table, recent))
                    .as(table + " : expiré depuis moins de 24 h")
                    .containsExactly(RECENTLY_EXPIRED);
            assertThat(remaining(table, live)).as(table + " : vivant").containsExactly(LIVE);
        }
    }

    @Test
    @DisplayName("DATA-06 : chaque table de codes a sa purge quotidienne")
    void data06EachCodeTableHasItsDailyPurge() {
        assertThat(purges)
                .extracting(DailyPurge::name)
                .contains("email_codes", "password_reset_tokens", "key_challenges");
    }

    @Test
    @DisplayName("DATA-06, ADR 0058 (décision 5) : un code expiré répond 422 CODE_EXPIRED, avant comme après sa purge")
    void data06ExpiredCodeAnswersTheSameAfterItsPurge() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        String name = TestAccount.name("prg_ver");
        AuthClient.Registered pending = client.register(name + "@exemple.ca", name);
        String code = client.codeSentTo(pending.email());
        jdbc.sql("UPDATE email_codes SET expires_at = :expiresAt WHERE user_id = :user")
                .param(
                        "expiresAt",
                        OffsetDateTime.ofInstant(clock.instant().minus(Duration.ofHours(25)), ZoneOffset.UTC))
                .param("user", pending.id())
                .update();

        for (int attempt = 0; attempt < 2; attempt++) {
            mvc.perform(client.unsafe(post("/api/v1/auth/verify-email"), pending.session(), Map.of("code", code)))
                    .andExpect(status().isUnprocessableContent())
                    .andExpect(jsonPath("$.code").value("CODE_EXPIRED"));
            if (attempt == 0) {
                purge("email_codes");
                assertThat(remaining("email_codes", pending.id()))
                        .as("ligne purgée")
                        .isEmpty();
            }
        }
    }

    private void purge(String name) {
        purges.stream()
                .filter(purge -> purge.name().equals(name))
                .findFirst()
                .orElseThrow()
                .purge(clock.instant());
    }
}
