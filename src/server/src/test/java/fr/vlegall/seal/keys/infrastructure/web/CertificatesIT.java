package fr.vlegall.seal.keys.infrastructure.web;

import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestRelations;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** 14.3, ADR 0043 (point 10), ADR 0046 (point 5) : {@code GET /api/v1/keys/certificates/{serial}}. */
@SealIntegrationTest
class CertificatesIT {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private MutableClock clock;

    @Autowired
    private JdbcClient jdbc;

    @AfterEach
    void reset() {
        mail.reset();
        clock.reset();
    }

    private ResultActions read(KeysTestClient caller, String serial) throws Exception {
        return mvc.perform(
                caller.client.from(get("/api/v1/keys/certificates/" + serial)).cookie(caller.session));
    }

    private ResultActions read(KeysTestClient caller, byte[] serial) throws Exception {
        return read(caller, Base64Url.encode(serial));
    }

    private void revoke(byte[] serial) {
        jdbc.sql("UPDATE identity_certificates SET revoked_at = now(), revocation_reason = 4 WHERE serial = ?")
                .param(serial)
                .update();
    }

    private static void notFound(ResultActions result) throws Exception {
        result.andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("KEY_NOT_FOUND"));
    }

    @Test
    @DisplayName("14.3, ADR 0046 (point 5) : son propre certificat se lit, avec revokedAt à null")
    void adr0046OwnCertificateReads() throws Exception {
        KeysTestClient account = KeysTestClient.account(mvc, mail, "cert_soi");
        byte[] serial = account.publishIdentity();

        read(account, serial)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.serial").value(Base64Url.encode(serial)))
                .andExpect(jsonPath("$.subjectId").value(account.id.toString()))
                .andExpect(jsonPath("$.signature").isString())
                .andExpect(jsonPath("$.revokedAt").value(nullValue()));
    }

    @Test
    @DisplayName(
            "ADR 0046 (point 5), FRD-11 : le certificat révoqué d'un ancien ami de la directe se lit, avec revokedAt")
    void adr0046FormerFriendRevokedCertificateReads() throws Exception {
        KeysTestClient reader = KeysTestClient.account(mvc, mail, "cert_lecteur_dir");
        KeysTestClient owner = KeysTestClient.account(mvc, mail, "cert_ancien_ami");
        byte[] serial = owner.publishIdentity();
        TestRelations.befriend(jdbc, reader.id, owner.id);
        TestRelations.direct(jdbc, reader.id, owner.id);
        TestRelations.unfriend(jdbc, reader.id, owner.id);
        revoke(serial);

        read(reader, serial)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.revokedAt").isString());
    }

    @Test
    @DisplayName("ADR 0046 (point 5) : le certificat d'un ancien membre d'un groupe où l'on est se lit")
    void adr0046FormerGroupMemberCertificateReads() throws Exception {
        KeysTestClient reader = KeysTestClient.account(mvc, mail, "cert_lecteur_grp");
        KeysTestClient owner = KeysTestClient.account(mvc, mail, "cert_ancien_mbr");
        byte[] serial = owner.publishIdentity();
        UUID group = TestRelations.group(jdbc, reader.id, owner.id);
        // Un message a eu lieu ensemble : la période du titulaire recoupe ce que le lecteur voit (ADR 0046, point 7).
        jdbc.sql("UPDATE conversations SET last_server_seq = 1 WHERE id = ?")
                .param(group)
                .update();
        TestRelations.leave(jdbc, group, owner.id);

        read(reader, serial).andExpect(status().isOk());
    }

    @Test
    @DisplayName("ADR 0061 (décision 1), KEY-34 : revokedAt est servi à la milliseconde, comme dans la CRL")
    void adr0061RevokedAtIsServedInMilliseconds() throws Exception {
        KeysTestClient account = KeysTestClient.account(mvc, mail, "cert_revoque_ms");
        byte[] serial = account.publishIdentity();
        jdbc.sql("UPDATE identity_certificates SET revoked_at = '2026-12-18T19:49:04.896368Z', revocation_reason = 4"
                        + " WHERE serial = ?")
                .param(serial)
                .update();

        read(account, serial)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.revokedAt").value("2026-12-18T19:49:04.896Z"));
    }

    @Test
    @DisplayName("ADR 0061 (décision 2), CNV-07 : un ancien membre lit le certificat d'un membre de sa période")
    void adr0061FormerMemberReadsCertificatesOfItsPeriod() throws Exception {
        KeysTestClient reader = KeysTestClient.account(mvc, mail, "cert_ex_lecteur");
        KeysTestClient owner = KeysTestClient.account(mvc, mail, "cert_ex_auteur");
        byte[] serial = owner.publishIdentity();
        UUID group = TestRelations.group(jdbc, owner.id, reader.id);
        jdbc.sql("UPDATE conversations SET last_server_seq = 1 WHERE id = ?")
                .param(group)
                .update();
        TestRelations.leave(jdbc, group, reader.id);
        departedAt(group, reader.id, serial, "+ interval '1 second'");

        read(reader, serial).andExpect(status().isOk());
    }

    @Test
    @DisplayName("ADR 0061 (décision 15), API-01 : un ancien membre ne lit pas un certificat émis après son départ")
    void adr0061FormerMemberDoesNotReadCertificatesIssuedAfterItsDeparture() throws Exception {
        KeysTestClient reader = KeysTestClient.account(mvc, mail, "cert_ex_avant");
        KeysTestClient owner = KeysTestClient.account(mvc, mail, "cert_ex_reinit");
        byte[] serial = owner.publishIdentity();
        UUID group = TestRelations.group(jdbc, owner.id, reader.id);
        jdbc.sql("UPDATE conversations SET last_server_seq = 1 WHERE id = ?")
                .param(group)
                .update();
        TestRelations.leave(jdbc, group, reader.id);
        departedAt(group, reader.id, serial, "- interval '1 second'");

        notFound(read(reader, serial));
    }

    @Test
    @DisplayName(
            "ADR 0061 (décision 2), CNV-07 : revenu puis reparti, il lit les certificats de sa dernière appartenance")
    void adr0061ReturningMemberReadsItsLastMembership() throws Exception {
        KeysTestClient admin = KeysTestClient.account(mvc, mail, "cert_rv_admin");
        KeysTestClient reader = KeysTestClient.account(mvc, mail, "cert_rv_lecteur");
        byte[] serial = admin.publishIdentity();
        UUID group = TestRelations.group(jdbc, admin.id, reader.id);
        lastSeq(group, 2);
        TestRelations.leave(jdbc, group, reader.id);
        rejoin(group, reader.id, 3);
        lastSeq(group, 5);
        TestRelations.leave(jdbc, group, reader.id);
        departedAt(group, reader.id, serial, "+ interval '1 second'");

        read(reader, serial).andExpect(status().isOk());
    }

    @Test
    @DisplayName(
            "ADR 0061 (décision 2), API-01 : le co-membre de sa seule première période, ou passé pendant son absence, rend 404")
    void adr0061EarlierPeriodsAreNotRead() throws Exception {
        KeysTestClient admin = KeysTestClient.account(mvc, mail, "cert_ab_admin");
        KeysTestClient reader = KeysTestClient.account(mvc, mail, "cert_ab_lecteur");
        KeysTestClient early = KeysTestClient.account(mvc, mail, "cert_ab_premier");
        KeysTestClient passing = KeysTestClient.account(mvc, mail, "cert_ab_passant");
        byte[] earlySerial = early.publishIdentity();
        byte[] passingSerial = passing.publishIdentity();
        UUID group = TestRelations.group(jdbc, admin.id, reader.id, early.id);
        lastSeq(group, 1);
        TestRelations.leave(jdbc, group, early.id);
        TestRelations.leave(jdbc, group, reader.id);
        rejoin(group, passing.id, 2);
        lastSeq(group, 3);
        TestRelations.leave(jdbc, group, passing.id);
        rejoin(group, reader.id, 4);

        notFound(read(reader, earlySerial));
        notFound(read(reader, passingSerial));
    }

    /** ADR 0061 (décision 15) : la date de départ de {@code user}, réglée sur l'émission du certificat {@code serial}. */
    private void departedAt(UUID conversation, UUID user, byte[] serial, String shift) {
        jdbc.sql(
                        "UPDATE conversation_members SET left_at = (SELECT not_before FROM identity_certificates WHERE serial = ?) "
                                + shift + " WHERE conversation_id = ? AND user_id = ?")
                .param(serial)
                .param(conversation)
                .param(user)
                .update();
    }

    private void lastSeq(UUID conversation, long seq) {
        jdbc.sql("UPDATE conversations SET last_server_seq = ? WHERE id = ?")
                .param(seq)
                .param(conversation)
                .update();
    }

    /** CNV-07 : {@code user} (re)joint {@code conversation} au numéro {@code seq}, comme en production. */
    private void rejoin(UUID conversation, UUID user, long seq) {
        jdbc.sql("INSERT INTO conversation_members (conversation_id, user_id, joined_seq) VALUES (?, ?, ?)"
                        + " ON CONFLICT (conversation_id, user_id) DO UPDATE SET joined_seq = EXCLUDED.joined_seq,"
                        + " left_at = NULL, left_seq = NULL")
                .param(conversation)
                .param(user)
                .param(seq)
                .update();
        jdbc.sql("INSERT INTO membership_periods (conversation_id, user_id, joined_seq) VALUES (?, ?, ?)")
                .param(conversation)
                .param(user)
                .param(seq)
                .update();
    }

    @Test
    @DisplayName("ADR 0061 (décision 2), API-01 : un ancien membre ne lit pas le certificat d'un arrivant d'après lui")
    void adr0061FormerMemberDoesNotReadLaterArrivals() throws Exception {
        KeysTestClient admin = KeysTestClient.account(mvc, mail, "cert_ex_admin");
        KeysTestClient reader = KeysTestClient.account(mvc, mail, "cert_ex_parti");
        KeysTestClient late = KeysTestClient.account(mvc, mail, "cert_ex_tardif");
        byte[] serial = late.publishIdentity();
        UUID group = TestRelations.group(jdbc, admin.id, reader.id);
        jdbc.sql("UPDATE conversations SET last_server_seq = 1 WHERE id = ?")
                .param(group)
                .update();
        TestRelations.leave(jdbc, group, reader.id);
        jdbc.sql("INSERT INTO conversation_members (conversation_id, user_id, joined_seq) VALUES (?, ?, 1)")
                .param(group)
                .param(late.id)
                .update();
        jdbc.sql("INSERT INTO membership_periods (conversation_id, user_id, joined_seq) VALUES (?, ?, 1)")
                .param(group)
                .param(late.id)
                .update();

        notFound(read(reader, serial));
    }

    @Test
    @DisplayName("ADR 0046 (point 7), API-01 : le certificat d'un membre parti avant l'arrivée du lecteur rend 404")
    void adr0046MemberGoneBeforeTheReaderArrivedIsNotRead() throws Exception {
        KeysTestClient admin = KeysTestClient.account(mvc, mail, "cert_admin_av");
        KeysTestClient owner = KeysTestClient.account(mvc, mail, "cert_parti_av");
        KeysTestClient reader = KeysTestClient.account(mvc, mail, "cert_arrive_ap");
        byte[] serial = owner.publishIdentity();
        UUID group = TestRelations.group(jdbc, admin.id, owner.id);
        jdbc.sql("UPDATE conversations SET last_server_seq = 2 WHERE id = ?")
                .param(group)
                .update();
        TestRelations.leave(jdbc, group, owner.id);
        jdbc.sql("INSERT INTO conversation_members (conversation_id, user_id, joined_seq) VALUES (?, ?, 2)")
                .param(group)
                .param(reader.id)
                .update();
        jdbc.sql("INSERT INTO membership_periods (conversation_id, user_id, joined_seq) VALUES (?, ?, 2)")
                .param(group)
                .param(reader.id)
                .update();

        notFound(read(reader, serial));
    }

    @Test
    @DisplayName(
            "ADR 0046 (point 5), ADR 0061 (décision 2), A01 : inconnu, groupe quitté sans message vu, numéro inconnu : 404")
    void adr0046OthersGetNotFound() throws Exception {
        KeysTestClient reader = KeysTestClient.account(mvc, mail, "cert_lecteur_x");
        KeysTestClient stranger = KeysTestClient.account(mvc, mail, "cert_inconnu");
        byte[] strangerSerial = stranger.publishIdentity();
        KeysTestClient member = KeysTestClient.account(mvc, mail, "cert_membre_x");
        byte[] memberSerial = member.publishIdentity();
        UUID group = TestRelations.group(jdbc, member.id, reader.id);
        TestRelations.leave(jdbc, group, reader.id);

        notFound(read(reader, strangerSerial));
        notFound(read(reader, memberSerial));
        notFound(read(reader, KeysTestClient.freshEkId()));
    }

    @Test
    @DisplayName("SEC-01, QA-05 : numéro mal formé, 400 VALIDATION_FAILED ; sans session, 401")
    void sec01MalformedSerialAndAnonymous() throws Exception {
        KeysTestClient reader = KeysTestClient.account(mvc, mail, "cert_mal_forme");

        read(reader, "AAAA")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        read(reader, "AAAAAAAAAAAAAAAAAAAAAA=").andExpect(status().isBadRequest());
        mvc.perform(reader.client.from(get("/api/v1/keys/certificates/AAAAAAAAAAAAAAAAAAAAAA")))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName(
            "ADR 0046 (point 5), A01 : un lecteur actif ailleurs ne lit ni l'inconnu d'une autre conversation ni l'invité en attente")
    void adr0046ActiveReaderStillGetsNotFoundForStrangers() throws Exception {
        KeysTestClient reader = KeysTestClient.account(mvc, mail, "cert_actif");
        KeysTestClient third = KeysTestClient.account(mvc, mail, "cert_tiers");
        KeysTestClient stranger = KeysTestClient.account(mvc, mail, "cert_autre_grp");
        KeysTestClient invited = KeysTestClient.account(mvc, mail, "cert_invite");
        byte[] strangerSerial = stranger.publishIdentity();
        byte[] invitedSerial = invited.publishIdentity();
        TestRelations.group(jdbc, reader.id, third.id);
        TestRelations.group(jdbc, stranger.id, third.id);
        jdbc.sql("INSERT INTO friend_requests (sender_id, receiver_id, status) VALUES (?, ?, 'PENDING')")
                .param(invited.id)
                .param(reader.id)
                .update();

        notFound(read(reader, strangerSerial));
        notFound(read(reader, invitedSerial));
    }

    @Test
    @DisplayName("QA-05 : session restreinte, 403 FORBIDDEN ; sans session, 401 UNAUTHENTICATED")
    void qa05AccessIsChecked() throws Exception {
        fr.vlegall.seal.support.AuthClient client = new fr.vlegall.seal.support.AuthClient(mvc, mail);
        jakarta.servlet.http.Cookie restricted =
                client.register("cert_restreint@exemple.ca", "cert_restreint").session();

        mvc.perform(client.from(get("/api/v1/keys/certificates/AAAAAAAAAAAAAAAAAAAAAA"))
                        .cookie(restricted))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(client.from(get("/api/v1/keys/certificates/AAAAAAAAAAAAAAAAAAAAAA")))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }
}
