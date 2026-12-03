package fr.vlegall.seal.keys.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.application.port.in.ReceiptKeysQuery;
import fr.vlegall.seal.keys.application.port.in.SenderKeysQuery;
import fr.vlegall.seal.keys.domain.model.SubkeyBinding;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/** MSG-24, ADR 0046 : les contrôles de clés que {@code messaging} demande à {@code keys}. */
@SealIntegrationTest
class SenderKeysIT {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private MutableClock clock;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private SenderKeysQuery keys;

    @Autowired
    private ReceiptKeysQuery receiptKeys;

    @AfterEach
    void reset() {
        mail.reset();
        clock.reset();
    }

    @Test
    @DisplayName(
            "NR-05 : l'IK d'un certificat courant du compte vérifie ses accusés ; d'un autre compte ou révoqué, rien")
    void nr05IdentityKeyOfACurrentCertificate() throws Exception {
        KeysTestClient reader = KeysTestClient.account(mvc, mail, "accuse_cert");
        KeysTestClient other = KeysTestClient.account(mvc, mail, "accuse_autre");
        byte[] serial = reader.publishIdentity();
        byte[] otherSerial = other.publishIdentity();
        UserId id = new UserId(reader.id);
        Instant now = clock.instant();
        byte[] ikPublic = jdbc.sql("SELECT ik_public FROM identity_certificates WHERE serial = ?")
                .param(serial)
                .query(byte[].class)
                .single();

        assertThat(receiptKeys.identityKey(id, serial, now))
                .hasValueSatisfying(ik -> assertThat(ik).isEqualTo(ikPublic));
        assertThat(receiptKeys.identityKey(id, otherSerial, now)).isEmpty();

        jdbc.sql("UPDATE identity_certificates SET revoked_at = now(), revocation_reason = 4 WHERE serial = ?")
                .param(serial)
                .update();

        assertThat(receiptKeys.identityKey(id, serial, now)).isEmpty();
    }

    @Test
    @DisplayName(
            "MSG-24 : le certificat courant de l'émetteur passe ; celui d'un autre ou un inconnu, non ; révoqué, il est dit révoqué")
    void msg24SenderCertificate() throws Exception {
        KeysTestClient sender = KeysTestClient.account(mvc, mail, "envoi_cert");
        KeysTestClient other = KeysTestClient.account(mvc, mail, "envoi_autre");
        byte[] serial = sender.publishIdentity();
        byte[] otherSerial = other.publishIdentity();
        UserId id = new UserId(sender.id);
        Instant now = clock.instant();

        assertThat(keys.currentCertificate(id, serial, now)).isTrue();
        assertThat(keys.currentCertificate(id, otherSerial, now)).isFalse();
        assertThat(keys.revokedCertificate(id, otherSerial)).isFalse();
        assertThat(keys.currentCertificate(id, KeysTestClient.freshEkId(), now)).isFalse();

        jdbc.sql("UPDATE identity_certificates SET revoked_at = now(), revocation_reason = 4 WHERE serial = ?")
                .param(serial)
                .update();

        assertThat(keys.currentCertificate(id, serial, now)).isFalse();
        assertThat(keys.revokedCertificate(id, serial)).isTrue();
    }

    @Test
    @DisplayName(
            "MSG-24 : une sous-clé vivante du certificat courant du destinataire passe ; expirée ou d'un autre, non")
    void msg24RecipientSubkey() throws Exception {
        KeysTestClient recipient = KeysTestClient.account(mvc, mail, "envoi_dest");
        KeysTestClient other = KeysTestClient.account(mvc, mail, "envoi_dest_autre");
        byte[] serial = recipient.publishIdentity();
        byte[] otherSerial = other.publishIdentity();
        Instant created = clock.instant().truncatedTo(ChronoUnit.MILLIS);
        byte[] ekId = recipient.publishSubkey(serial, created);
        byte[] othersEkId = other.publishSubkey(otherSerial, created);
        UserId id = new UserId(recipient.id);

        assertThat(keys.liveSubkey(id, ekId, clock.instant())).isTrue();
        assertThat(keys.liveSubkey(id, othersEkId, clock.instant())).isFalse();
        assertThat(keys.liveSubkey(id, KeysTestClient.freshEkId(), clock.instant()))
                .isFalse();
        assertThat(keys.liveSubkey(id, ekId, clock.instant().plus(SubkeyBinding.VALIDITY)))
                .as("expirée")
                .isFalse();

        jdbc.sql("UPDATE identity_certificates SET revoked_at = now(), revocation_reason = 4 WHERE serial = ?")
                .param(serial)
                .update();

        assertThat(keys.liveSubkey(id, ekId, clock.instant().plus(Duration.ofMinutes(1))))
                .as("sous-clé d'un certificat révoqué")
                .isFalse();
    }

    @Test
    @DisplayName(
            "MSG-24, KEY-34 : après un nouveau certificat, la sous-clé de l'ancien ne compte plus ; celle du nouveau, oui")
    void msg24SubkeyOfASupersededCertificate() throws Exception {
        KeysTestClient recipient = KeysTestClient.account(mvc, mail, "envoi_remplace");
        byte[] oldSerial = recipient.publishIdentity();
        Instant created = clock.instant().truncatedTo(ChronoUnit.MILLIS);
        byte[] oldEkId = recipient.publishSubkey(oldSerial, created);
        jdbc.sql("UPDATE identity_certificates SET revoked_at = now(), revocation_reason = 4 WHERE serial = ?")
                .param(oldSerial)
                .update();
        byte[] newSerial = fr.vlegall.seal.support.TestMessages.certify(jdbc, recipient.id);
        byte[] newEkId = fr.vlegall.seal.support.TestMessages.subkey(jdbc, recipient.id, newSerial);
        UserId id = new UserId(recipient.id);

        assertThat(keys.liveSubkey(id, oldEkId, clock.instant()))
                .as("ancien certificat")
                .isFalse();
        assertThat(keys.liveSubkey(id, newEkId, clock.instant()))
                .as("nouveau certificat")
                .isTrue();
    }

    @Test
    @DisplayName("MSG-24 : le certificat de l'émetteur vaut de notBefore inclus à notAfter exclu")
    void msg24CertificateValidityBounds() throws Exception {
        KeysTestClient sender = KeysTestClient.account(mvc, mail, "envoi_bornes");
        byte[] serial = sender.publishIdentity();
        UserId id = new UserId(sender.id);
        Instant notBefore = jdbc.sql("SELECT not_before FROM identity_certificates WHERE serial = ?")
                .param(serial)
                .query(java.sql.Timestamp.class)
                .single()
                .toInstant();
        Instant notAfter = jdbc.sql("SELECT not_after FROM identity_certificates WHERE serial = ?")
                .param(serial)
                .query(java.sql.Timestamp.class)
                .single()
                .toInstant();

        assertThat(keys.currentCertificate(id, serial, notBefore)).isTrue();
        assertThat(keys.currentCertificate(id, serial, notBefore.minusMillis(1)))
                .isFalse();
        assertThat(keys.currentCertificate(id, serial, notAfter.minusMillis(1))).isTrue();
        assertThat(keys.currentCertificate(id, serial, notAfter)).as("expiré").isFalse();
        assertThat(keys.revokedCertificate(id, serial))
                .as("expiré n'est pas révoqué")
                .isFalse();
    }
}
