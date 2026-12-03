package fr.vlegall.seal.messaging.infrastructure.persistence.adapter;

import fr.vlegall.seal.messaging.domain.model.Receipt;
import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import fr.vlegall.seal.messaging.domain.port.out.ReceiptRepository;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** {@code receipts} par {@link JdbcClient}, dans la transaction en cours (CDC 13, NR-05). */
@Component
public class ReceiptRepositoryAdapter implements ReceiptRepository {

    private final JdbcClient jdbc;

    public ReceiptRepositoryAdapter(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** La clé primaire (message, destinataire, type) départage un doublon, même concurrent, sans erreur. */
    @Override
    public boolean store(SignedReceipt signed) {
        Receipt receipt = signed.receipt();
        return jdbc.sql("INSERT INTO receipts (message_id, recipient_id, kind, receipt_bytes, signature)"
                                + " VALUES (:message, :recipient, :kind, :bytes, :signature) ON CONFLICT DO NOTHING")
                        .param("message", receipt.messageId())
                        .param("recipient", receipt.recipientId())
                        .param("kind", receipt.kind().code())
                        .param("bytes", receipt.encode())
                        .param("signature", signed.signature())
                        .update()
                == 1;
    }

    /** Relus depuis leurs octets signés : ce que l'émetteur vérifie est ce qui a été stocké. */
    @Override
    public List<SignedReceipt> forMessage(UUID messageId) {
        return jdbc.sql("SELECT receipt_bytes, signature FROM receipts WHERE message_id = :message"
                        + " ORDER BY created_at, recipient_id, kind")
                .param("message", messageId)
                .query((row, number) ->
                        new SignedReceipt(Receipt.decode(row.getBytes("receipt_bytes")), row.getBytes("signature")))
                .list();
    }
}
