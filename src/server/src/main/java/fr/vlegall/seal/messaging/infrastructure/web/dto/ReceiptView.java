package fr.vlegall.seal.messaging.infrastructure.web.dto;

import fr.vlegall.seal.messaging.domain.model.Receipt;
import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import java.time.Instant;
import java.util.Base64;

/**
 * NR-04, NR-05 : un accusé signé en JSON, rendu par {@code receipt.new} et {@code GET /messages/{id}/receipts} (ADR
 * 0049). Date en ISO 8601, octets en base64url ; le client remet la date en millisecondes pour vérifier la signature.
 */
public record ReceiptView(
        int kind,
        String messageId,
        String conversationId,
        String recipientId,
        String recipientCertSerial,
        String payloadHash,
        Instant at,
        String signature) {

    private static final Base64.Encoder BASE64URL = Base64.getUrlEncoder().withoutPadding();

    public static ReceiptView of(SignedReceipt signed) {
        Receipt receipt = signed.receipt();
        return new ReceiptView(
                receipt.kind().code(),
                receipt.messageId().toString(),
                receipt.conversationId().toString(),
                receipt.recipientId().toString(),
                BASE64URL.encodeToString(receipt.recipientCertSerial()),
                BASE64URL.encodeToString(receipt.payloadHash()),
                receipt.at(),
                BASE64URL.encodeToString(signed.signature()));
    }
}
