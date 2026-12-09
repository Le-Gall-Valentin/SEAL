package fr.vlegall.seal.mfa.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealServerTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TestWebSocketClient;
import fr.vlegall.seal.support.TotpAccount;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.web.servlet.MockMvc;

/** AUTH-24, TRN-11, TRN-12 : la poignée de main /ws exige aussi le second facteur (ADR 0055, décision 3). */
@SealServerTest
class SecondFactorWebSocketIT {

    private static final Duration WAIT = Duration.ofSeconds(5);

    @LocalServerPort
    private int port;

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

    private Cookie login(TestAccount account) throws Exception {
        return AuthClient.sessionOf(mvc.perform(account.client.unsafe(
                        post("/api/v1/auth/login"),
                        null,
                        Map.of("login", account.username, "password", AuthClient.PASSWORD)))
                .andExpect(status().isNoContent())
                .andReturn());
    }

    @Test
    @DisplayName("AUTH-24, TRN-11 : une session qui attend le TOTP est refusée en 403 ; complète, elle se connecte")
    void auth24HandshakeNeedsTheSecondFactor() throws Exception {
        TotpAccount totp = TotpAccount.enable(mvc, TestAccount.fresh(mvc, mail, "ws_mfa"), clock);
        TestWebSocketClient ws = new TestWebSocketClient(port);
        Cookie pending = login(totp.account());

        assertThat(ws.handshakeStatus(pending, TestWebSocketClient.ORIGIN)).isEqualTo(403);
        Cookie complete = AuthClient.sessionOf(mvc.perform(totp.account()
                        .client
                        .unsafe(post("/api/v1/auth/login/totp"), pending, Map.of("code", totp.code(clock, 1))))
                .andExpect(status().isNoContent())
                .andReturn());
        assertThat(ws.handshakeStatus(complete, TestWebSocketClient.ORIGIN)).isEqualTo(101);
    }

    @Test
    @DisplayName(
            "AUTH-24, TRN-12 : activer le TOTP ferme les WebSockets des autres sessions (4401), qui ne se rouvrent pas")
    void auth24EnablingClosesOtherWebSockets() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "ws_other");
        Cookie other = login(account);
        TestWebSocketClient ws = new TestWebSocketClient(port);
        TestWebSocketClient.Connection connection = ws.connect(other, TestWebSocketClient.ORIGIN);

        TotpAccount totp = TotpAccount.enable(mvc, account, clock);

        assertThat(connection.closeCode(WAIT)).isEqualTo(4401);
        assertThat(ws.handshakeStatus(other, TestWebSocketClient.ORIGIN)).isEqualTo(403);
        assertThat(ws.handshakeStatus(totp.session(), TestWebSocketClient.ORIGIN))
                .isEqualTo(101);
    }
}
