package fr.vlegall.seal.mfa.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.application.port.in.VerifySecondFactorUseCase;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.Race;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TotpCodes;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;

/** AUTH-42, AUTH-43, A06 : un code présenté deux fois en même temps ne passe qu'une fois (ADR 0055). */
@SealIntegrationTest
class TotpReplayRaceIT {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private MutableClock clock;

    @Autowired
    private VerifySecondFactorUseCase secondFactor;

    @AfterEach
    void reset() {
        mail.reset();
        clock.reset();
    }

    private record Enabled(UserId user, String secret, List<String> recoveryCodes) {}

    private Enabled enabled(String prefix) throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, prefix);
        String secret = AuthClient.body(mvc.perform(account.unsafe(post("/api/v1/account/totp/setup"), null))
                        .andExpect(status().isOk())
                        .andReturn())
                .get("secret")
                .asString();
        JsonNode body = AuthClient.body(mvc.perform(account.unsafe(
                        post("/api/v1/account/totp/enable"), Map.of("code", TotpCodes.at(secret, clock.instant(), 0))))
                .andExpect(status().isOk())
                .andReturn());
        List<String> codes = new ArrayList<>();
        body.get("recoveryCodes").forEach(node -> codes.add(node.asString()));
        return new Enabled(new UserId(account.id), secret, codes);
    }

    @Test
    @DisplayName("AUTH-42, A06 : deux vérifications concurrentes du même code TOTP, un seul succès")
    void auth42ConcurrentReplayPassesOnce() throws Exception {
        Enabled account = enabled("totp_race");
        String next = TotpCodes.at(account.secret(), clock.instant(), 1);

        List<Boolean> results = Race.run(2, index -> secondFactor.verify(account.user(), next));

        assertThat(results).containsExactlyInAnyOrder(true, false);
    }

    @Test
    @DisplayName("AUTH-43, A06 : deux vérifications concurrentes du même code de secours, un seul succès")
    void auth43ConcurrentRecoveryCodePassesOnce() throws Exception {
        Enabled account = enabled("totp_racer");
        String code = account.recoveryCodes().get(3);

        List<Boolean> results = Race.run(2, index -> secondFactor.verify(account.user(), code));

        assertThat(results).containsExactlyInAnyOrder(true, false);
    }
}
