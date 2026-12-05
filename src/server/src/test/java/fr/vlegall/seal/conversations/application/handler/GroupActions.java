package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationSummary;
import fr.vlegall.seal.conversations.domain.model.GroupName;
import fr.vlegall.seal.conversations.domain.model.GroupOpType;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

/**
 * Les cinq handlers de groupe, chaque action signée par l'IK de son acteur comme le ferait son client (GRP-10, ADR
 * 0051) : les tests de handlers gardent la forme des actions de P0.
 */
final class GroupActions {

    final CreateGroupHandler creation;
    final AddMembersHandler addition;
    final ExcludeMemberHandler exclusion;
    final LeaveConversationHandler departure;
    final RenameGroupHandler renaming;
    private final InMemoryConversations store;

    GroupActions(InMemoryConversations store) {
        this.store = store;
        GroupOps ops = store.groupOps();
        creation =
                new CreateGroupHandler(store.repository(), store.activeFriends(), store.summaries(), ops, store.clock);
        addition =
                new AddMembersHandler(store.repository(), store.activeFriends(), store.summaries(), ops, store.clock);
        exclusion = new ExcludeMemberHandler(store.repository(), ops, store.clock);
        departure = new LeaveConversationHandler(store.repository(), ops, store.clock);
        renaming = new RenameGroupHandler(store.repository(), store.summaries(), ops, store.clock);
    }

    ConversationSummary create(UserId creator, String name, Set<UserId> members) {
        ConversationId id = store.freshGroupId();
        List<UserId> targets = Stream.concat(members.stream(), Stream.of(creator))
                .distinct()
                .sorted(UserId.POSTGRES_ORDER)
                .toList();
        return creation.create(
                creator, id, name, members, store.sign(creator, id, GroupOpType.CREATE, targets, signedName(name)));
    }

    ConversationSummary admit(UserId caller, ConversationId id, Set<UserId> newcomers) {
        List<UserId> targets = newcomers.stream().sorted(UserId.POSTGRES_ORDER).toList();
        return addition.admit(caller, id, newcomers, store.sign(caller, id, GroupOpType.ADD, targets, ""));
    }

    void exclude(UserId caller, ConversationId id, UserId target) {
        exclusion.exclude(caller, id, target, store.sign(caller, id, GroupOpType.REMOVE, List.of(target), ""));
    }

    void leave(UserId caller, ConversationId id) {
        departure.leave(caller, id, store.sign(caller, id, GroupOpType.LEAVE, List.of(), ""));
    }

    ConversationSummary rename(UserId caller, ConversationId id, String name) {
        return renaming.rename(
                caller, id, name, store.sign(caller, id, GroupOpType.RENAME, List.of(), signedName(name)));
    }

    /** Le nom tel que le handler le signe (normalisé par {@link GroupName}), ou tel quel s'il est refusé. */
    private static String signedName(String name) {
        try {
            return GroupName.parse(name).value();
        } catch (RuntimeException refused) {
            return name;
        }
    }
}
