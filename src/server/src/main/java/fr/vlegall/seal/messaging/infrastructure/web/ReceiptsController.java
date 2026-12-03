package fr.vlegall.seal.messaging.infrastructure.web;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.application.port.in.ReceiptsQuery;
import fr.vlegall.seal.messaging.infrastructure.web.dto.ReceiptView;
import fr.vlegall.seal.messaging.infrastructure.web.dto.ReceiptsPageView;
import fr.vlegall.seal.security.web.CurrentUser;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** NR-05 : {@code GET /api/v1/messages/{id}/receipts}, pour le seul émetteur du message (ADR 0049, décision 13). */
@RestController
public class ReceiptsController {

    private final ReceiptsQuery receipts;

    public ReceiptsController(ReceiptsQuery receipts) {
        this.receipts = receipts;
    }

    @GetMapping("/api/v1/messages/{id}/receipts")
    public ReceiptsPageView receipts(@CurrentUser UserId user, @PathVariable UUID id) {
        return new ReceiptsPageView(
                receipts.forMessage(user, id).stream().map(ReceiptView::of).toList());
    }
}
