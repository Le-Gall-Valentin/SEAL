package fr.vlegall.seal.conversations.infrastructure.web.dto;

import fr.vlegall.seal.conversations.domain.model.MessagesPage;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** CNV-05, ADR 0046 : une page d'historique, croissante, et le curseur à repasser dans le même sens ({@code null} à la fin). */
public record MessagesPageView(
        List<MessageView> items, @Nullable Long next) {

    public MessagesPageView {
        items = List.copyOf(items);
    }

    public static MessagesPageView of(MessagesPage page) {
        return new MessagesPageView(
                page.items().stream().map(MessageView::of).toList(),
                page.next().isPresent() ? page.next().getAsLong() : null);
    }
}
