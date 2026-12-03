package fr.vlegall.seal.conversations.infrastructure.web.dto;

import fr.vlegall.seal.conversations.domain.model.GroupOpsPage;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** GRP-12 : une page du journal, par {@code seq} croissant, et le curseur suivant ({@code null} à la fin). */
public record GroupOpsPageView(
        List<GroupOpView> items, @Nullable Long next) {

    public GroupOpsPageView {
        items = List.copyOf(items);
    }

    public static GroupOpsPageView of(GroupOpsPage page) {
        return new GroupOpsPageView(
                page.items().stream().map(GroupOpView::of).toList(),
                page.next().isPresent() ? page.next().getAsLong() : null);
    }
}
