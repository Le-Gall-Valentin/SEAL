package fr.vlegall.seal.messaging.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.messaging.application.EnvelopeReader;
import fr.vlegall.seal.messaging.application.port.in.SubmitReceiptsUseCase;
import fr.vlegall.seal.messaging.domain.model.Message;
import fr.vlegall.seal.messaging.domain.model.MessageException;
import fr.vlegall.seal.messaging.domain.model.Receipt;
import fr.vlegall.seal.messaging.domain.model.ReceiptKind;
import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import fr.vlegall.seal.messaging.domain.port.out.MessageRepository;
import fr.vlegall.seal.messaging.domain.port.out.ReadReceiptPolicyPort;
import fr.vlegall.seal.messaging.domain.port.out.ReceiptCertificatePort;
import fr.vlegall.seal.messaging.domain.port.out.ReceiptNotificationPort;
import fr.vlegall.seal.messaging.domain.port.out.ReceiptRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

@ApplicationService
public class SubmitReceiptsHandler implements SubmitReceiptsUseCase {

    /** ADR 0049, décision 10 : un lot de 1 à 50 accusés. */
    static final int MAX_BATCH = 50;

    /** Comme {@code sentAt} en 7.7 (étape 10) : 5 minutes d'écart au plus avec l'horloge du serveur. */
    static final Duration MAX_SKEW = Duration.ofMinutes(5);

    private final MessageRepository messages;
    private final ReceiptRepository receipts;
    private final ReceiptCertificatePort certificates;
    private final ReadReceiptPolicyPort policy;
    private final ReceiptNotificationPort notifications;
    private final JsonMapper json;
    private final Clock clock;

    public SubmitReceiptsHandler(
            MessageRepository messages,
            ReceiptRepository receipts,
            ReceiptCertificatePort certificates,
            ReadReceiptPolicyPort policy,
            ReceiptNotificationPort notifications,
            JsonMapper json,
            Clock clock) {
        this.messages = messages;
        this.receipts = receipts;
        this.certificates = certificates;
        this.policy = policy;
        this.notifications = notifications;
        this.json = EnvelopeReader.strict(json);
        this.clock = clock;
    }

    /**
     * Tout le lot est vérifié avant la première écriture : un accusé invalide refuse le lot entier (ADR 0049, décision
     * 10). Seuls les accusés nouveaux sont relayés, à l'émetteur de chaque message.
     */
    @Override
    @Transactional
    public void submit(UserId recipient, List<SignedReceipt> batch) {
        if (batch.isEmpty() || batch.size() > MAX_BATCH) {
            throw new MessageException.Invalid();
        }
        Instant now = clock.instant();
        Map<SignedReceipt, UUID> senders = new LinkedHashMap<>();
        for (SignedReceipt signed : batch) {
            senders.put(signed, verify(recipient, signed, now));
        }
        Map<UUID, List<SignedReceipt>> relayed = new LinkedHashMap<>();
        senders.forEach((signed, sender) -> {
            if (receipts.store(signed)) {
                relayed.computeIfAbsent(sender, ignored -> new java.util.ArrayList<>())
                        .add(signed);
            }
        });
        relayed.forEach((sender, list) -> notifications.relay(new UserId(sender), list));
    }

    /** Les contrôles de NR-05, dans l'ordre ; rend l'émetteur du message accusé. */
    private UUID verify(UserId recipient, SignedReceipt signed, Instant now) {
        Receipt receipt = signed.receipt();
        if (!receipt.recipientId().equals(recipient.value())
                || Duration.between(receipt.at(), now).abs().compareTo(MAX_SKEW) > 0) {
            throw new MessageException.Invalid();
        }
        Message message = messages.find(receipt.messageId())
                .filter(found -> found.conversationId().equals(receipt.conversationId()))
                .orElseThrow(MessageException.NotFound::new);
        if (message.senderId().equals(recipient.value())) {
            throw new MessageException.Invalid(); // ADR 0049, décision 9 : jamais pour ses propres messages
        }
        Set<UUID> addressees = EnvelopeReader.read(
                        EnvelopeReader.parse(json, message.envelopeJson()), message.serverReceivedAt())
                .recipientIds();
        if (!addressees.contains(recipient.value())) {
            throw new MessageException.NotFound();
        }
        if (receipt.kind() == ReceiptKind.READ && !policy.sendsReadReceipts(recipient)) {
            throw new MessageException.Forbidden();
        }
        byte[] ik = certificates
                .identityKey(recipient, receipt.recipientCertSerial(), now)
                .orElseThrow(() -> certificates.revoked(recipient, receipt.recipientCertSerial())
                        ? new MessageException.CertificateRevoked()
                        : new MessageException.KeyNotFound());
        if (!Ed25519.verify(ik, receipt.encode(), signed.signature())) {
            throw new MessageException.InvalidSignature();
        }
        return message.senderId();
    }
}
