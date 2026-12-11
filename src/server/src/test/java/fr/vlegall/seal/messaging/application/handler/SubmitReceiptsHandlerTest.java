package fr.vlegall.seal.messaging.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.messaging.domain.model.Message;
import fr.vlegall.seal.messaging.domain.model.MessageTimestamp;
import fr.vlegall.seal.messaging.domain.model.Receipt;
import fr.vlegall.seal.messaging.domain.model.ReceiptKind;
import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import fr.vlegall.seal.messaging.domain.port.out.ConversationMemberPort;
import fr.vlegall.seal.messaging.domain.port.out.ReadReceiptPolicyPort;
import fr.vlegall.seal.messaging.domain.port.out.ReceiptCertificatePort;
import fr.vlegall.seal.messaging.domain.port.out.ReceiptNotificationPort;
import fr.vlegall.seal.support.ProtocolVectors;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** NR-04, NR-05 : accusés signés reçus, vérifiés, stockés et relayés à l'émetteur (CDC 9, ADR 0049). */
@DisplayName("NR-05 : réception des accusés signés")
class SubmitReceiptsHandlerTest {

    private static final ProtocolVectors VECTORS = ProtocolVectors.envelope();
    private static final UUID MESSAGE = UUID.fromString("01a1b34e-fa60-70d1-92d3-d4d5d6d7d8d9");
    private static final UUID CONVERSATION = UUID.fromString("0192f7a1-ffff-7000-8000-00000000c0c0");
    private static final UUID ALICE = UUID.fromString("0192f7a1-ffff-7000-8000-00000000a11c");
    private static final UUID BOB = UUID.fromString("0192f7a1-ffff-7000-8000-000000000b0b");
    private static final UUID CAROL = UUID.fromString("0192f7a1-ffff-7000-8000-0000000ca201");
    private static final Instant RECEIVED = Instant.ofEpochMilli(1_794_009_661_500L);
    private static final Instant NOW = RECEIVED.plusSeconds(30);
    private static final byte[] BOB_SERIAL = filled(0x0b);
    private static final byte[] PAYLOAD_HASH = filled(0x77, 32);

    private final InMemoryMessages messages = new InMemoryMessages();
    private final InMemoryReceipts receipts = new InMemoryReceipts();
    private final Certificates certificates = new Certificates();
    private final Policy policy = new Policy();
    private final Notifications notifications = new Notifications();
    private final Members members = new Members();
    private final Ed25519.GeneratedKey bobIk = Ed25519.generate();
    private final SubmitReceiptsHandler handler = new SubmitReceiptsHandler(
            messages,
            receipts,
            certificates,
            policy,
            notifications,
            members,
            JsonMapper.builder().build(),
            Clock.fixed(NOW, ZoneOffset.UTC));

    private static byte[] filled(int value) {
        return filled(value, 16);
    }

    private static byte[] filled(int value, int length) {
        byte[] bytes = new byte[length];
        Arrays.fill(bytes, (byte) value);
        return bytes;
    }

    /** Certificats connus : celui de Bob, de numéro {@link #BOB_SERIAL}, sauf révocation. */
    private final class Certificates implements ReceiptCertificatePort {
        boolean revoked;
        int lookups;

        @Override
        public Optional<byte[]> identityKey(UserId owner, byte[] serial, Instant at) {
            lookups++;
            boolean bobs = owner.value().equals(BOB) && Arrays.equals(serial, BOB_SERIAL) && at.equals(NOW);
            return bobs && !revoked ? Optional.of(bobIk.publicKey()) : Optional.empty();
        }

        @Override
        public boolean revoked(UserId owner, byte[] serial) {
            return revoked && owner.value().equals(BOB) && Arrays.equals(serial, BOB_SERIAL);
        }
    }

    private static final class Policy implements ReadReceiptPolicyPort {
        final Set<UUID> silent = new HashSet<>();

        @Override
        public boolean sendsReadReceipts(UserId user) {
            return !silent.contains(user.value());
        }
    }

    /** Membres actifs de {@link #CONVERSATION} : tous, sauf les anciens membres ; compte les lectures. */
    private static final class Members implements ConversationMemberPort {
        final Set<UUID> left = new HashSet<>();
        int lookups;

        @Override
        public boolean activeMember(UserId user, UUID conversationId) {
            lookups++;
            return conversationId.equals(CONVERSATION) && !left.contains(user.value());
        }
    }

    private static final class Notifications implements ReceiptNotificationPort {
        final List<Map.Entry<UserId, List<SignedReceipt>>> sent = new ArrayList<>();

        @Override
        public void relay(UserId sender, List<SignedReceipt> relayed) {
            sent.add(Map.entry(sender, List.copyOf(relayed)));
        }
    }

    @BeforeEach
    void storeTheMessage() {
        messages.store(new Message(
                MESSAGE,
                CONVERSATION,
                1,
                ALICE,
                1,
                filled(0x10),
                VECTORS.value("envelope").toString(),
                new byte[32],
                RECEIVED,
                new MessageTimestamp(new byte[] {1}, new byte[64])));
    }

    private SignedReceipt signed(ReceiptKind kind, UUID recipient, UUID message, UUID conversation, Instant at) {
        Receipt receipt = new Receipt(kind, message, conversation, recipient, BOB_SERIAL, PAYLOAD_HASH, at);
        return new SignedReceipt(receipt, Ed25519.sign(bobIk.privateKey(), receipt.encode()));
    }

    private SignedReceipt bobs(ReceiptKind kind) {
        return signed(kind, BOB, MESSAGE, CONVERSATION, NOW);
    }

    private void refused(List<SignedReceipt> batch, ErrorCode code) {
        assertThatThrownBy(() -> handler.submit(new UserId(BOB), batch))
                .isInstanceOf(SealException.class)
                .extracting(e -> ((SealException) e).code())
                .isEqualTo(code);
        assertThat(receipts.stored).isEmpty();
        assertThat(notifications.sent).isEmpty();
    }

    @Test
    @DisplayName("NR-05 : un accusé de signature valide est stocké et relayé à l'émetteur")
    void nr05ValidReceiptIsStoredAndRelayed() {
        SignedReceipt delivered = bobs(ReceiptKind.DELIVERED);
        SignedReceipt read = bobs(ReceiptKind.READ);

        handler.submit(new UserId(BOB), List.of(delivered, read));

        assertThat(receipts.stored).containsExactly(delivered, read);
        assertThat(notifications.sent).containsExactly(Map.entry(new UserId(ALICE), List.of(delivered, read)));
    }

    @Test
    @DisplayName(
            "CNV-07, ADR 0056 (décision 24) : un ancien membre n'accuse plus ; NOT_FOUND, rien de stocké ni relayé")
    void cnv07FormerMemberCannotAccuse() {
        members.left.add(BOB);

        refused(List.of(bobs(ReceiptKind.DELIVERED), bobs(ReceiptKind.READ)), ErrorCode.NOT_FOUND);
    }

    @Test
    @DisplayName("CNV-07, ADR 0056 (décision 24) : l'appartenance se lit une fois par conversation et par lot")
    void cnv07MembershipIsReadOncePerConversation() {
        handler.submit(new UserId(BOB), List.of(bobs(ReceiptKind.DELIVERED), bobs(ReceiptKind.READ)));

        assertThat(receipts.stored).hasSize(2);
        assertThat(members.lookups).isEqualTo(1);
    }

    @Test
    @DisplayName("NR-05 : un doublon est ignoré sans erreur, et n'est pas relayé une seconde fois")
    void nr05DuplicateIsIgnored() {
        handler.submit(new UserId(BOB), List.of(bobs(ReceiptKind.DELIVERED)));

        handler.submit(new UserId(BOB), List.of(bobs(ReceiptKind.DELIVERED)));

        assertThat(receipts.stored).hasSize(1);
        assertThat(notifications.sent).hasSize(1);
    }

    @Test
    @DisplayName("NR-05 : un certificat révoqué du destinataire donne CERTIFICATE_REVOKED")
    void nr05RevokedCertificateIsRefused() {
        certificates.revoked = true;

        refused(List.of(bobs(ReceiptKind.DELIVERED)), ErrorCode.CERTIFICATE_REVOKED);
    }

    @Test
    @DisplayName("NR-05 : un numéro de série qui n'est pas un certificat du destinataire donne KEY_NOT_FOUND")
    void nr05UnknownCertificateGivesKeyNotFound() {
        Receipt receipt =
                new Receipt(ReceiptKind.DELIVERED, MESSAGE, CONVERSATION, BOB, filled(0x0c), PAYLOAD_HASH, NOW);

        refused(
                List.of(new SignedReceipt(receipt, Ed25519.sign(bobIk.privateKey(), receipt.encode()))),
                ErrorCode.KEY_NOT_FOUND);
    }

    @Test
    @DisplayName("NR-05 : une signature fausse donne INVALID_SIGNATURE")
    void nr05ForgedSignatureIsRefused() {
        SignedReceipt delivered = bobs(ReceiptKind.DELIVERED);
        byte[] forged = delivered.signature();
        forged[0] ^= 1;

        refused(List.of(new SignedReceipt(delivered.receipt(), forged)), ErrorCode.INVALID_SIGNATURE);
    }

    @Test
    @DisplayName(
            "NR-05 : un destinataire absent de l'enveloppe, ou un message d'une autre conversation, donne NOT_FOUND")
    void nr05RecipientAndConversationMustMatch() {
        assertThatThrownBy(() -> handler.submit(
                        new UserId(CAROL), List.of(signed(ReceiptKind.DELIVERED, CAROL, MESSAGE, CONVERSATION, NOW))))
                .isInstanceOf(SealException.class)
                .extracting(e -> ((SealException) e).code())
                .isEqualTo(ErrorCode.NOT_FOUND);
        refused(List.of(signed(ReceiptKind.DELIVERED, BOB, MESSAGE, UUID.randomUUID(), NOW)), ErrorCode.NOT_FOUND);
        refused(List.of(signed(ReceiptKind.DELIVERED, BOB, UUID.randomUUID(), CONVERSATION, NOW)), ErrorCode.NOT_FOUND);
    }

    @Test
    @DisplayName("NR-04 : un accusé pour son propre message, ou au nom d'un autre, donne VALIDATION_FAILED")
    void nr04OwnMessageOrForeignRecipientIsRefused() {
        assertThatThrownBy(() -> handler.submit(
                        new UserId(ALICE), List.of(signed(ReceiptKind.DELIVERED, ALICE, MESSAGE, CONVERSATION, NOW))))
                .isInstanceOf(SealException.class)
                .extracting(e -> ((SealException) e).code())
                .isEqualTo(ErrorCode.VALIDATION_FAILED);
        assertThatThrownBy(() -> handler.submit(new UserId(CAROL), List.of(bobs(ReceiptKind.DELIVERED))))
                .isInstanceOf(SealException.class)
                .extracting(e -> ((SealException) e).code())
                .isEqualTo(ErrorCode.VALIDATION_FAILED);
    }

    @Test
    @DisplayName("NR-04 : une date à plus de 5 minutes de l'horloge du serveur donne VALIDATION_FAILED")
    void nr04SkewedDateIsRefused() {
        Instant late = NOW.plus(Duration.ofMinutes(5)).plusMillis(1);
        Instant early = NOW.minus(Duration.ofMinutes(5)).minusMillis(1);

        refused(List.of(signed(ReceiptKind.DELIVERED, BOB, MESSAGE, CONVERSATION, late)), ErrorCode.VALIDATION_FAILED);
        refused(List.of(signed(ReceiptKind.DELIVERED, BOB, MESSAGE, CONVERSATION, early)), ErrorCode.VALIDATION_FAILED);
    }

    @Test
    @DisplayName("NR-04, ADR 0053 (décision 12) : une date à exactement 5 minutes de l'horloge du serveur est refusée")
    void adr0053ExactlyFiveMinutesIsRefused() {
        Instant edge = NOW.plus(Duration.ofMinutes(5));

        refused(List.of(signed(ReceiptKind.DELIVERED, BOB, MESSAGE, CONVERSATION, edge)), ErrorCode.VALIDATION_FAILED);
    }

    @Test
    @DisplayName("NR-04, ADR 0049 (décision 19) : un accusé daté avant l'arrivée du message donne VALIDATION_FAILED")
    void nr04ReceiptBeforeTheMessageIsRefused() {
        Instant before = RECEIVED.minusMillis(1);

        refused(
                List.of(signed(ReceiptKind.DELIVERED, BOB, MESSAGE, CONVERSATION, before)),
                ErrorCode.VALIDATION_FAILED);
        handler.submit(new UserId(BOB), List.of(signed(ReceiptKind.DELIVERED, BOB, MESSAGE, CONVERSATION, RECEIVED)));
        assertThat(receipts.stored).hasSize(1);
    }

    @Test
    @DisplayName("NR-04, ADR 0049 (décision 10) : un lot qui accuse deux fois le même message et type est refusé")
    void nr04DuplicateInABatchIsRefused() {
        refused(List.of(bobs(ReceiptKind.DELIVERED), bobs(ReceiptKind.DELIVERED)), ErrorCode.VALIDATION_FAILED);
    }

    @Test
    @DisplayName("NR-05, ADR 0049 (décision 10) : un lot lit chaque message et chaque certificat une seule fois")
    void nr05BatchReadsEachMessageAndCertificateOnce() {
        handler.submit(new UserId(BOB), List.of(bobs(ReceiptKind.DELIVERED), bobs(ReceiptKind.READ)));

        assertThat(messages.finds).isEqualTo(1);
        assertThat(certificates.lookups).isEqualTo(1);
    }

    @Test
    @DisplayName("NR-04, ACC-06 : un READ de qui a désactivé les accusés de lecture donne FORBIDDEN ; DELIVERED passe")
    void nr04ReadNeedsTheReadReceiptPreference() {
        policy.silent.add(BOB);

        refused(List.of(bobs(ReceiptKind.READ)), ErrorCode.FORBIDDEN);
        handler.submit(new UserId(BOB), List.of(bobs(ReceiptKind.DELIVERED)));
        assertThat(receipts.stored).hasSize(1);
    }

    @Test
    @DisplayName("NR-04, ADR 0049 : un lot vide ou de 51 accusés, ou dont un accusé est invalide, est refusé en entier")
    void nr04BatchBoundsAndAtomicity() {
        refused(List.of(), ErrorCode.VALIDATION_FAILED);
        List<SignedReceipt> tooMany = IntStream.range(0, 51)
                .mapToObj(i -> bobs(ReceiptKind.DELIVERED))
                .toList();
        refused(tooMany, ErrorCode.VALIDATION_FAILED);
        SignedReceipt forged = new SignedReceipt(bobs(ReceiptKind.READ).receipt(), new byte[64]);
        refused(List.of(bobs(ReceiptKind.DELIVERED), forged), ErrorCode.INVALID_SIGNATURE);
    }
}
