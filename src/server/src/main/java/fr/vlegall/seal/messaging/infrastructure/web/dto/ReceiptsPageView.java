package fr.vlegall.seal.messaging.infrastructure.web.dto;

import java.util.List;

/** NR-05 : {@code GET /api/v1/messages/{id}/receipts} rend {@code {items}}, au plus un accusé par destinataire et type. */
public record ReceiptsPageView(List<ReceiptView> items) {

    public ReceiptsPageView {
        items = List.copyOf(items);
    }

    @Override
    public List<ReceiptView> items() {
        return List.copyOf(items);
    }
}
