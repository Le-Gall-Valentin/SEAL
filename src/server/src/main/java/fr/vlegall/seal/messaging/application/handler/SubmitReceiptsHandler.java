package fr.vlegall.seal.messaging.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.ClientClock;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.messaging.application.EnvelopeReader;
import fr.vlegall.seal.messaging.application.port.in.SubmitReceiptsUseCase;
import fr.vlegall.seal.messaging.domain.model.MessageException;
import fr.vlegall.seal.messaging.domain.model.Receipt;
import fr.vlegall.seal.messaging.domain.model.ReceiptKind;
import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import fr.vlegall.seal.messaging.domain.port.out.ConversationMemberPort;
import fr.vlegall.seal.messaging.domain.port.out.MessageRepository;
import fr.vlegall.seal.messaging.domain.port.out.ReadReceiptPolicyPort;
import fr.vlegall.seal.messaging.domain.port.out.ReceiptCertificatePort;
import fr.vlegall.seal.messaging.domain.port.out.ReceiptNotificationPort;
import fr.vlegall.seal.messaging.domain.port.out.ReceiptRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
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

    private final MessageRepository messages;
    private final ReceiptRepository receipts;
    private final ReceiptCertificatePort certificates;
    private final ReadReceiptPolicyPort policy;
    private final ReceiptNotificationPort notifications;
    private final ConversationMemberPort members;
    private final JsonMapper json;
    private final Clock clock;

    public SubmitReceiptsHandler(
            MessageRepository messages,
            ReceiptRepository receipts,
            ReceiptCertificatePort certificates,
            ReadReceiptPolicyPort policy,
            ReceiptNotificationPort notifications,
            ConversationMemberPort members,
            JsonMapper json,
            Clock clock) {
        this.messages = messages;
        this.receipts = receipts;
        this.certificates = certificates;
        this.policy = policy;
        this.notifications = notifications;
        this.members = members;
        this.json = EnvelopeReader.strict(json);
        this.clock = clock;
    }

    /**
     * Tout le lot est vérifié avant la première écriture : un accusé invalide refuse le lot entier (ADR 0049, décision
     * 10). Chaque message et chaque certificat se lisent une fois par lot ; un lot qui accuse deux fois le même message
     * et le même type est refusé. Seuls les accusés nouveaux sont relayés, à l'émetteur de chaque message.
     */
    @Override
    @Transactional
    public void submit(UserId recipient, List<SignedReceipt> batch) {
        if (batch.isEmpty() || batch.size() > MAX_BATCH) {
            throw new MessageException.Invalid();
        }
        Batch reads = new Batch(recipient, clock.instant());
        List<Map.Entry<SignedReceipt, UUID>> checked = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (SignedReceipt signed : batch) {
            Receipt receipt = signed.receipt();
            if (!seen.add(receipt.messageId() + ":" + receipt.kind())) {
                throw new MessageException.Invalid();
            }
            checked.add(Map.entry(signed, reads.verify(signed)));
        }
        Map<UUID, List<SignedReceipt>> relayed = new LinkedHashMap<>();
        for (Map.Entry<SignedReceipt, UUID> entry : checked) {
            if (receipts.store(entry.getKey())) {
                relayed.computeIfAbsent(entry.getValue(), ignored -> new ArrayList<>())
                        .add(entry.getKey());
            }
        }
        relayed.forEach((sender, list) -> notifications.relay(new UserId(sender), list));
    }

    /** Les lectures d'un lot, chacune faite une fois (B9 de l'audit : ni N+1 ni travail amplifié par les doublons). */
    private final class Batch {

        private final UserId recipient;
        private final Instant now;
        private final Map<UUID, Accused> messagesRead = new HashMap<>();
        private final Map<String, byte[]> keysRead = new HashMap<>();
        private final Map<UUID, Boolean> membershipsRead = new HashMap<>();

        Batch(UserId recipient, Instant now) {
            this.recipient = recipient;
            this.now = now;
        }

        /** Les contrôles de NR-05, dans l'ordre ; rend l'émetteur du message accusé. */
        UUID verify(SignedReceipt signed) {
            Receipt receipt = signed.receipt();
            if (!receipt.recipientId().equals(recipient.value()) || !ClientClock.isFresh(receipt.at(), now)) {
                throw new MessageException.Invalid();
            }
            Accused accused = messagesRead.computeIfAbsent(receipt.messageId(), this::accused);
            if (accused == null || !accused.conversationId().equals(receipt.conversationId())) {
                throw new MessageException.NotFound();
            }
            if (accused.senderId().equals(recipient.value())) {
                throw new MessageException.Invalid(); // ADR 0049, décision 9 : jamais pour ses propres messages
            }
            // CNV-07, ADR 0056 (décision 24) : un ancien membre n'accuse plus, même un message d'avant son départ.
            if (!accused.recipientIds().contains(recipient.value())
                    || !membershipsRead.computeIfAbsent(
                            accused.conversationId(), conversation -> members.activeMember(recipient, conversation))) {
                throw new MessageException.NotFound();
            }
            // ADR 0049, décision 19 : un accusé ne précède jamais l'arrivée du message, signée en millisecondes.
            if (receipt.at().isBefore(accused.receivedAt())) {
                throw new MessageException.Invalid();
            }
            if (receipt.kind() == ReceiptKind.READ && !policy.sendsReadReceipts(recipient)) {
                throw new MessageException.Forbidden();
            }
            byte[] serial = receipt.recipientCertSerial();
            byte[] ik = keysRead.computeIfAbsent(
                    Base64.getEncoder().encodeToString(serial),
                    ignored -> certificates
                            .identityKey(recipient, serial, now)
                            .orElseThrow(() -> certificates.revoked(recipient, serial)
                                    ? new MessageException.CertificateRevoked()
                                    : new MessageException.KeyNotFound()));
            if (!Ed25519.verify(ik, receipt.encode(), signed.signature())) {
                throw new MessageException.InvalidSignature();
            }
            return accused.senderId();
        }

        /** Le message accusé, ses destinataires signés lus une fois ; {@code null} s'il n'existe pas. */
        private Accused accused(UUID messageId) {
            return messages.find(messageId)
                    .map(message -> new Accused(
                            message.conversationId(),
                            message.senderId(),
                            EnvelopeReader.read(
                                            EnvelopeReader.parse(json, message.envelopeJson()),
                                            message.serverReceivedAt())
                                    .recipientIds(),
                            message.serverReceivedAt().truncatedTo(ChronoUnit.MILLIS)))
                    .orElse(null);
        }
    }

    /** Ce qu'un accusé doit respecter de son message. */
    private record Accused(UUID conversationId, UUID senderId, Set<UUID> recipientIds, Instant receivedAt) {}
}
