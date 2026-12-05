package fr.vlegall.seal.conversations.domain.model;

import java.util.List;
import java.util.OptionalLong;

/** GRP-12 : une page du journal signé, par {@code seq} croissant, et le {@code seq} après lequel lire la suite. */
public record GroupOpsPage(List<SignedGroupOp> items, OptionalLong next) {

    public GroupOpsPage {
        items = List.copyOf(items);
    }
}
