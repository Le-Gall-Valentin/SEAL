package fr.vlegall.seal.keys.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealServerTest;
import fr.vlegall.seal.support.TestRelations;
import fr.vlegall.seal.support.TestWebSocketClient;
import java.time.Duration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** KEY-34, ADR 0043 (précisions), ADR 0046 : key.changed aux amis et aux membres des conversations communes. */
@SealServerTest
class KeyChangedIT {

    private static final Duration WAIT = Duration.ofSeconds(5);
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @LocalServerPort
    private int port;

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private JdbcClient jdbc;

    private TestWebSocketClient.Connection connect(KeysTestClient account) throws Exception {
        return new TestWebSocketClient(port).connect(account.session, TestWebSocketClient.ORIGIN);
    }

    @Test
    @DisplayName(
            "KEY-34, ADR 0046 : un certificat émis s'annonce aux amis et aux membres d'un groupe commun, pas aux autres")
    void key34NewCertificateIsAnnouncedToContacts() throws Exception {
        KeysTestClient owner = KeysTestClient.account(mvc, mail, "kc_titulaire");
        KeysTestClient friend = KeysTestClient.account(mvc, mail, "kc_ami");
        KeysTestClient member = KeysTestClient.account(mvc, mail, "kc_membre");
        KeysTestClient stranger = KeysTestClient.account(mvc, mail, "kc_inconnu");
        TestRelations.befriend(jdbc, owner.id, friend.id);
        TestRelations.group(jdbc, member.id, owner.id);
        TestWebSocketClient.Connection friendSocket = connect(friend);
        TestWebSocketClient.Connection memberSocket = connect(member);
        TestWebSocketClient.Connection strangerSocket = connect(stranger);

        owner.publishIdentity();

        for (TestWebSocketClient.Connection socket :
                new TestWebSocketClient.Connection[] {friendSocket, memberSocket}) {
            String text = socket.next(WAIT);
            assertThat(text).as("key.changed attendu").isNotNull();
            JsonNode frame = JSON.readTree(text);
            assertThat(frame.get("type").asString()).isEqualTo("key.changed");
            assertThat(frame.get("payload").get("userId").asString()).isEqualTo(owner.id.toString());
        }
        assertThat(strangerSocket.next(Duration.ofSeconds(1)))
                .as("rien pour un inconnu")
                .isNull();
    }

    @Test
    @DisplayName("KEY-34, ADR 0046 : une réinitialisation s'annonce aux contacts ; un refus n'annonce rien")
    void key34ResetIsAnnouncedAndARefusalIsNot() throws Exception {
        KeysTestClient owner = KeysTestClient.account(mvc, mail, "kc_raz");
        KeysTestClient friend = KeysTestClient.account(mvc, mail, "kc_raz_ami");
        KeysTestClient stranger = KeysTestClient.account(mvc, mail, "kc_raz_inc");
        TestRelations.befriend(jdbc, owner.id, friend.id);
        owner.saveVault(KeysTestClient.vault(1, 64, 1));
        owner.publishIdentity();
        TestWebSocketClient.Connection friendSocket = connect(friend);
        TestWebSocketClient.Connection strangerSocket = connect(stranger);

        owner.reset(owner.resetBody(Ed25519.generate(), KeysTestClient.vault(1, 64, 2)))
                .andExpect(status().isConflict());
        assertThat(friendSocket.next(Duration.ofSeconds(1)))
                .as("rien sur un refus")
                .isNull();

        owner.reset(owner.resetBody(Ed25519.generate(), KeysTestClient.vault(2, 64, 2)))
                .andExpect(status().isOk());

        JsonNode frame = JSON.readTree(friendSocket.next(WAIT));
        assertThat(frame.get("type").asString()).isEqualTo("key.changed");
        assertThat(frame.get("payload").get("userId").asString()).isEqualTo(owner.id.toString());
        assertThat(strangerSocket.next(Duration.ofSeconds(1)))
                .as("rien pour un inconnu")
                .isNull();
    }
}
