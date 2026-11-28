package fr.vlegall.seal.conversations.domain.model;

import java.util.List;
import java.util.Objects;
import java.util.OptionalLong;

/** CNV-05 : une page d'historique, croissante, et le curseur à repasser dans le même sens (ADR 0046). */
public record MessagesPage(List<PostedMessage> items, OptionalLong next) {

    public MessagesPage {
        items = List.copyOf(items);
        Objects.requireNonNull(next, "next");
    }
}
