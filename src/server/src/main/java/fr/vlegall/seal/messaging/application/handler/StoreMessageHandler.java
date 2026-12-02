package fr.vlegall.seal.messaging.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.application.EnvelopeReader;
import fr.vlegall.seal.messaging.application.port.in.StoreMessageUseCase;
import fr.vlegall.seal.messaging.application.port.in.StoredMessage;
import fr.vlegall.seal.messaging.domain.model.EnvelopeHash;
import fr.vlegall.seal.messaging.domain.model.Message;
import fr.vlegall.seal.messaging.domain.model.MessageException;
import fr.vlegall.seal.messaging.domain.model.MessageTimestamp;
import fr.vlegall.seal.messaging.domain.model.VisibleEnvelope;
import fr.vlegall.seal.messaging.domain.model.Wrap;
import fr.vlegall.seal.messaging.domain.port.out.KeyCheckPort;
import fr.vlegall.seal.messaging.domain.port.out.MessageRepository;
import fr.vlegall.seal.messaging.domain.port.out.TimestampPort;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.OptionalLong;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

@ApplicationService
public class StoreMessageHandler implements StoreMessageUseCase {

    private final MessageRepository messages;
    private final KeyCheckPort keys;
    private final TimestampPort timestamps;
    private final JsonMapper json;

    public StoreMessageHandler(
            MessageRepository messages, KeyCheckPort keys, TimestampPort timestamps, JsonMapper json) {
        this.messages = messages;
        this.keys = keys;
        this.timestamps = timestamps;
        this.json = EnvelopeReader.strict(json);
    }

    /**
     * Dans la transaction de l'orchestrateur (DATA-02) : l'enveloppe est relue et contrôlée ici, source de vérité, puis
     * ses clés (MSG-24), puis le rejeu (MSG-25, ADR 0046 point 3). Un refus annule toute la transaction.
     */
    @Override
    // ADR 0046 (audit, B6) : dans la transaction de conversations, qui tient le verrou et vient d'allouer serverSeq.
    @Transactional(propagation = Propagation.MANDATORY)
    public StoredMessage store(String envelopeJson, long senderSeq, long serverSeq, Instant at) {
        Instant receivedAt = at.truncatedTo(ChronoUnit.MILLIS);
        VisibleEnvelope envelope = EnvelopeReader.read(EnvelopeReader.parse(json, envelopeJson), receivedAt);
        if (senderSeq < 1) {
            throw new MessageException.Invalid();
        }
        UserId sender = new UserId(envelope.senderId());
        if (!keys.currentCertificate(sender, envelope.senderCertSerial(), receivedAt)) {
            throw keys.revokedCertificate(sender, envelope.senderCertSerial())
                    ? new MessageException.CertificateRevoked()
                    : new MessageException.KeyNotFound();
        }
        for (Wrap wrap : envelope.wraps()) {
            if (!keys.liveSubkey(new UserId(wrap.recipientId()), wrap.ekId(), receivedAt)) {
                throw new MessageException.KeyNotFound();
            }
        }
        OptionalLong last = messages.lastSenderSeq(envelope.conversationId(), envelope.senderId());
        if (last.isPresent() && senderSeq <= last.getAsLong()) {
            throw new MessageException.Duplicate();
        }
        byte[] envelopeHash = EnvelopeHash.of(envelope);
        // NR-03 : jeton signé dans la transaction de l'insertion, après l'allocation de serverSeq (ADR 0049, décision
        // 5).
        MessageTimestamp timestamp = timestamps.stamp(
                envelope.messageId(),
                envelope.conversationId(),
                envelope.senderId(),
                envelopeHash,
                receivedAt,
                serverSeq);
        Message message = new Message(
                envelope.messageId(),
                envelope.conversationId(),
                serverSeq,
                envelope.senderId(),
                senderSeq,
                envelope.senderCertSerial(),
                envelopeJson,
                envelopeHash,
                receivedAt,
                timestamp);
        if (!messages.store(message)) {
            throw new MessageException.Duplicate();
        }
        return new StoredMessageView(message);
    }
}
