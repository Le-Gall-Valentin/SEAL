package fr.vlegall.seal.messaging.application;

import static fr.vlegall.seal.messaging.application.JsonFields.bytes;
import static fr.vlegall.seal.messaging.application.JsonFields.requireFields;
import static fr.vlegall.seal.messaging.application.JsonFields.string;
import static fr.vlegall.seal.messaging.application.JsonFields.uuid;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.domain.model.MessageException;
import fr.vlegall.seal.messaging.domain.model.Receipt;
import fr.vlegall.seal.messaging.domain.model.ReceiptKind;
import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import tools.jackson.databind.JsonNode;

/**
 * NR-04 : la charge de {@code receipt.send}, {@code {receipts: [{kind, messageId, conversationId, recipientCertSerial,
 * payloadHash, at, signature}]}} (ADR 0049). Le destinataire est le compte de la session, jamais un champ de la trame.
 * Champs exacts et formats stricts ; tout écart lève {@link MessageException.Invalid}.
 */
public final class ReceiptReader {

    private static final Set<String> PAYLOAD_FIELDS = Set.of("receipts");
    private static final Set<String> RECEIPT_FIELDS =
            Set.of("kind", "messageId", "conversationId", "recipientCertSerial", "payloadHash", "at", "signature");

    private ReceiptReader() {}

    public static List<SignedReceipt> read(UserId recipient, JsonNode payload) {
        requireFields(payload, PAYLOAD_FIELDS);
        JsonNode receipts = payload.get("receipts");
        if (!receipts.isArray()) {
            throw new MessageException.Invalid();
        }
        List<SignedReceipt> read = new ArrayList<>();
        for (JsonNode node : receipts) {
            requireFields(node, RECEIPT_FIELDS);
            try {
                read.add(new SignedReceipt(
                        new Receipt(
                                kind(node),
                                uuid(node, "messageId"),
                                uuid(node, "conversationId"),
                                recipient.value(),
                                bytes(node, "recipientCertSerial"),
                                bytes(node, "payloadHash"),
                                at(node)),
                        bytes(node, "signature")));
            } catch (IllegalArgumentException malformed) {
                throw new MessageException.Invalid();
            }
        }
        return read;
    }

    private static ReceiptKind kind(JsonNode node) {
        JsonNode kind = node.get("kind");
        if (!kind.isIntegralNumber() || !kind.canConvertToInt()) {
            throw new MessageException.Invalid();
        }
        return ReceiptKind.fromCode(kind.intValue());
    }

    /** La date signée est en millisecondes : une précision plus fine ne se signerait pas telle quelle. */
    private static Instant at(JsonNode node) {
        try {
            Instant at = Instant.parse(string(node, "at"));
            if (!at.equals(at.truncatedTo(ChronoUnit.MILLIS))) {
                throw new MessageException.Invalid();
            }
            return at;
        } catch (DateTimeParseException malformed) {
            throw new MessageException.Invalid();
        }
    }
}
