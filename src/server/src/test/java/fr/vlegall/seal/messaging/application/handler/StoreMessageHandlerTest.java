package fr.vlegall.seal.messaging.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.application.EnvelopeReader;
import fr.vlegall.seal.messaging.application.port.in.StoredMessage;
import fr.vlegall.seal.messaging.domain.model.EnvelopeHash;
import fr.vlegall.seal.messaging.domain.model.Message;
import fr.vlegall.seal.messaging.domain.model.MessageTimestamp;
import fr.vlegall.seal.messaging.domain.model.VisibleEnvelope;
import fr.vlegall.seal.messaging.domain.port.out.KeyCheckPort;
import fr.vlegall.seal.messaging.domain.port.out.TimestampPort;
import fr.vlegall.seal.support.ProtocolVectors;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

class StoreMessageHandlerTest {

    private static final ProtocolVectors VECTORS = ProtocolVectors.envelope();
    private static final String ENVELOPE = VECTORS.value("envelope").toString();
    private static final Instant AT = Instant.ofEpochMilli(
                    Long.parseLong(VECTORS.value("receivedAt").asString()))
            .plusNanos(123_456);
    private static final VisibleEnvelope READ = EnvelopeReader.read(VECTORS.value("envelope"), AT);

    private final InMemoryMessages messages = new InMemoryMessages();
    private final Keys keys = new Keys();
    private final Stamps stamps = new Stamps();
    private final StoreMessageHandler handler =
            new StoreMessageHandler(messages, keys, stamps, JsonMapper.builder().build());

    /** NR-03 : l'Autorité de test ; elle garde la dernière demande et rend un jeton reconnaissable. */
    private static final class Stamps implements TimestampPort {
        final List<List<Object>> requests = new ArrayList<>();

        @Override
        public MessageTimestamp stamp(
                UUID messageId,
                UUID conversationId,
                UUID senderId,
                byte[] envelopeHash,
                Instant serverReceivedAt,
                long serverSeq) {
            requests.add(
                    List.of(messageId, conversationId, senderId, List.of(envelopeHash), serverReceivedAt, serverSeq));
            return new MessageTimestamp(new byte[] {(byte) serverSeq}, new byte[64]);
        }
    }

    /**
     * Clés de l'émetteur et des destinataires, toutes valides par défaut. La doublure ne répond oui qu'aux arguments de
     * l'enveloppe des vecteurs, lus à la date de réception tronquée à la milliseconde : un argument faux échoue.
     */
    private static final class Keys implements KeyCheckPort {
        boolean current = true;
        boolean revoked;
        final Set<String> deadSubkeys = new HashSet<>();

        private static boolean sender(UserId sender, byte[] serial) {
            return sender.value().equals(READ.senderId()) && Arrays.equals(serial, READ.senderCertSerial());
        }

        private static boolean received(Instant at) {
            return at.equals(AT.truncatedTo(ChronoUnit.MILLIS));
        }

        @Override
        public boolean currentCertificate(UserId sender, byte[] serial, Instant at) {
            return current && sender(sender, serial) && received(at);
        }

        @Override
        public boolean revokedCertificate(UserId sender, byte[] serial) {
            return revoked && sender(sender, serial);
        }

        @Override
        public boolean liveSubkey(UserId recipient, byte[] ekId, Instant at) {
            boolean known = READ.wraps().stream()
                    .anyMatch(wrap -> wrap.recipientId().equals(recipient.value()) && Arrays.equals(wrap.ekId(), ekId));
            return known && received(at) && !deadSubkeys.contains(Arrays.toString(ekId));
        }
    }

    private static void refused(Runnable store, ErrorCode code) {
        assertThatThrownBy(store::run)
                .isInstanceOf(SealException.class)
                .extracting(e -> ((SealException) e).code())
                .isEqualTo(code);
    }

    @Test
    @DisplayName("MSG-27, ADR 0046 : le message est stocké sous son serverSeq, à la milliseconde, avec son empreinte")
    void msg27StoresTheMessage() {
        StoredMessage stored = handler.store(ENVELOPE, 3, 7, AT);

        assertThat(stored.messageId()).isEqualTo(READ.messageId());
        assertThat(stored.conversationId()).isEqualTo(READ.conversationId());
        assertThat(stored.serverSeq()).isEqualTo(7);
        assertThat(stored.serverReceivedAt()).isEqualTo(AT.truncatedTo(ChronoUnit.MILLIS));
        assertThat(stored.envelopeJson()).isEqualTo(ENVELOPE);
        Message message = messages.stored.getFirst();
        assertThat(message.senderSeq()).isEqualTo(3);
        assertThat(message.senderCertSerial()).isEqualTo(READ.senderCertSerial());
        assertThat(message.envelopeHash()).isEqualTo(EnvelopeHash.of(READ));
    }

    @Test
    @DisplayName(
            "NR-03 : le message est stocké avec le jeton de son serverSeq, de son heure tronquée et de son empreinte")
    void nr03StoresTheTimestampToken() {
        StoredMessage stored = handler.store(ENVELOPE, 3, 7, AT);

        assertThat(stamps.requests).hasSize(1);
        List<Object> request = stamps.requests.getFirst();
        assertThat(request.subList(0, 3)).containsExactly(READ.messageId(), READ.conversationId(), READ.senderId());
        assertThat((byte[]) ((List<?>) request.get(3)).getFirst()).isEqualTo(EnvelopeHash.of(READ));
        assertThat(request.subList(4, 6)).containsExactly(AT.truncatedTo(ChronoUnit.MILLIS), 7L);
        assertThat(messages.stored.getFirst().timestamp().token()).containsExactly(7);
        assertThat(stored.senderId()).isEqualTo(READ.senderId());
        assertThat(stored.envelopeHash()).isEqualTo(EnvelopeHash.of(READ));
        assertThat(stored.timestampSignature()).hasSize(64);
    }

    @Test
    @DisplayName("NR-03 : un message refusé n'est pas horodaté")
    void nr03RefusedMessageIsNotStamped() {
        keys.current = false;

        refused(() -> handler.store(ENVELOPE, 1, 1, AT), ErrorCode.KEY_NOT_FOUND);
        assertThat(stamps.requests).isEmpty();
    }

    @Test
    @DisplayName("MSG-24 : un certificat révoqué donne CERTIFICATE_REVOKED, un autre KEY_NOT_FOUND ; rien n'est stocké")
    void msg24SenderCertificate() {
        keys.current = false;
        refused(() -> handler.store(ENVELOPE, 1, 1, AT), ErrorCode.KEY_NOT_FOUND);

        keys.revoked = true;
        refused(() -> handler.store(ENVELOPE, 1, 1, AT), ErrorCode.CERTIFICATE_REVOKED);

        assertThat(messages.stored).isEmpty();
    }

    @Test
    @DisplayName("MSG-24 : une encapsulation vers une sous-clé morte ou étrangère donne KEY_NOT_FOUND")
    void msg24RecipientSubkey() {
        keys.deadSubkeys.add(Arrays.toString(READ.wraps().getLast().ekId()));

        refused(() -> handler.store(ENVELOPE, 1, 1, AT), ErrorCode.KEY_NOT_FOUND);
        assertThat(messages.stored).isEmpty();
    }

    @Test
    @DisplayName(
            "MSG-25, ADR 0046 (point 3) : rejeu du messageId, ou senderSeq qui ne dépasse pas le dernier : DUPLICATE_MESSAGE")
    void msg25Replays() {
        handler.store(ENVELOPE, 5, 1, AT);

        refused(() -> handler.store(ENVELOPE, 6, 2, AT), ErrorCode.DUPLICATE_MESSAGE);
        assertThat(messages.stored).hasSize(1);
    }

    @Test
    @DisplayName(
            "ADR 0046 (point 3) : un senderSeq égal ou inférieur au dernier de l'émetteur est refusé, un trou admis")
    void adr0046SenderSeqMustGrow() {
        messages.stored.add(new Message(
                java.util.UUID.randomUUID(),
                READ.conversationId(),
                1,
                READ.senderId(),
                5,
                READ.senderCertSerial(),
                "{}",
                new byte[32],
                AT,
                new MessageTimestamp(new byte[] {1}, new byte[64])));

        refused(() -> handler.store(ENVELOPE, 5, 2, AT), ErrorCode.DUPLICATE_MESSAGE);
        refused(() -> handler.store(ENVELOPE, 4, 2, AT), ErrorCode.DUPLICATE_MESSAGE);
        assertThat(handler.store(ENVELOPE, 9, 2, AT).serverSeq()).isEqualTo(2);
    }

    @Test
    @DisplayName("MSG-21 : JSON illisible, enveloppe hors du format ou senderSeq nul : VALIDATION_FAILED")
    void msg21Malformed() {
        refused(() -> handler.store("{", 1, 1, AT), ErrorCode.VALIDATION_FAILED);
        refused(() -> handler.store("[]", 1, 1, AT), ErrorCode.VALIDATION_FAILED);
        refused(() -> handler.store(ENVELOPE, 0, 1, AT), ErrorCode.VALIDATION_FAILED);
        assertThat(messages.stored).isEmpty();
    }

    @Test
    @DisplayName("MSG-20, ADR 0046 (audit, B6) : store exige la transaction de l'appelant, qui tient le verrou de la"
            + " conversation")
    void msg20StoreJoinsTheCallersTransaction() throws NoSuchMethodException {
        Transactional transaction = StoreMessageHandler.class
                .getMethod("store", String.class, long.class, long.class, Instant.class)
                .getAnnotation(Transactional.class);

        assertThat(transaction.propagation()).isEqualTo(Propagation.MANDATORY);
    }
}
