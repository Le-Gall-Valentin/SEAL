package fr.vlegall.seal.conversations.domain.model;

import fr.vlegall.seal.common.UserId;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalLong;

/**
 * GRP-03, GRP-10, GRP-11 : les règles du journal de groupe signé (CDC 8.2, ADR 0039, ADR 0051), en fonctions pures. La
 * signature de l'opération est vérifiée avant, par l'appelant ; ici, son chaînage puis ses droits. Le client applique
 * les mêmes règles (GRP-12) : serveur et clients déduisent donc la même liste de membres.
 */
public final class GroupJournal {

    /** ADR 0051, décision 6 : l'arrivée au plus petit {@code seq}, puis le plus petit identifiant. */
    private static final Comparator<Map.Entry<UserId, Long>> SENIORITY =
            Map.Entry.<UserId, Long>comparingByValue().thenComparing(Map.Entry.comparingByKey(UserId.POSTGRES_ORDER));

    private GroupJournal() {}

    /**
     * GRP-01, GRP-10 : l'état que fonde CREATE ; le créateur figure parmi les membres initiaux et administre. ADR 0053
     * (décision 8) : son {@code prevHash} vaut 32 zéros, comme l'exigent les clients ; sinon 400 et non 409, qui ferait
     * tirer un autre identifiant.
     */
    public static GroupState create(GroupOp op) {
        if (op.type() != GroupOpType.CREATE || !Arrays.equals(op.prevHash(), new byte[GroupOp.HASH_BYTES])) {
            throw new ConversationException.InvalidOp();
        }
        if (!op.targets().contains(op.actor())) {
            throw new ConversationException.InvalidOp();
        }
        Map<UserId, Long> arrivals = new HashMap<>();
        op.targets().forEach(member -> arrivals.put(member, 1L));
        return new GroupState(
                op.conversationId(), 1, op.hash(), arrivals, Optional.of(op.actor()), op.normalizedName());
    }

    /** L'état après {@code op}, qui doit suivre {@code state} ; refusée, une exception de {@link ConversationException}. */
    public static GroupState apply(GroupState state, GroupOp op) {
        if (!op.conversationId().equals(state.conversationId())) {
            throw new ConversationException.InvalidOp();
        }
        if (op.seq() != state.seq() + 1 || !Arrays.equals(op.prevHash(), state.opHash())) {
            throw new ConversationException.StaleGroupState(); // GRP-11
        }
        UserId actor = op.actor();
        Map<UserId, Long> arrivals = new HashMap<>(state.arrivals());
        UserId admin = state.admin().orElse(null);
        String name = state.name();
        switch (op.type()) {
            // Garde inatteignable : GroupOp impose seq 1 à CREATE, et le chaînage ci-dessus exige seq 2 au moins.
            case CREATE -> throw new ConversationException.InvalidOp();
            case ADD -> {
                requireMember(state, actor);
                if (op.targets().stream().anyMatch(state::isMember)) {
                    throw new ConversationException.InvalidOp();
                }
                if (arrivals.size() + op.targets().size() > Conversation.MAX_MEMBERS) {
                    throw new ConversationException.GroupFull();
                }
                op.targets().forEach(newcomer -> arrivals.put(newcomer, op.seq()));
            }
            case REMOVE -> {
                requireMember(state, actor);
                UserId target = op.targets().getFirst();
                if (!actor.equals(admin) || target.equals(actor)) {
                    throw new ConversationException.Forbidden(); // ADR 0039 : l'administrateur part par LEAVE
                }
                if (!state.isMember(target)) {
                    throw new ConversationException.NotAMember();
                }
                arrivals.remove(target);
            }
            case LEAVE -> {
                requireMember(state, actor);
                arrivals.remove(actor);
                if (actor.equals(admin)) {
                    admin = successor(arrivals);
                }
            }
            case RENAME -> {
                requireMember(state, actor);
                if (!actor.equals(admin)) {
                    throw new ConversationException.Forbidden();
                }
                name = op.normalizedName();
            }
        }
        return new GroupState(state.conversationId(), op.seq(), op.hash(), arrivals, Optional.ofNullable(admin), name);
    }

    /** GRP-12 : l'état au terme d'une chaîne entière, depuis CREATE. */
    public static GroupState replay(List<GroupOp> ops) {
        GroupState state = create(ops.getFirst());
        for (GroupOp op : ops.subList(1, ops.size())) {
            state = apply(state, op);
        }
        return state;
    }

    /**
     * GRP-12, CNV-07 (ADR 0051 décision 5, ADR 0052 décision 1) : le dernier {@code seq} du journal que {@code reader}
     * peut lire : tout, s'il est membre ; jusqu'à l'opération qui l'a fait partir (LEAVE ou REMOVE), s'il l'a été ;
     * vide s'il n'a jamais été membre.
     */
    public static OptionalLong readableUpTo(UserId reader, List<GroupOp> chain) {
        boolean member = false;
        long departure = 0;
        for (GroupOp op : chain) {
            boolean arrives = (op.type() == GroupOpType.CREATE || op.type() == GroupOpType.ADD)
                    && op.targets().contains(reader);
            boolean leaves = (op.type() == GroupOpType.LEAVE && op.actor().equals(reader))
                    || (op.type() == GroupOpType.REMOVE && op.targets().contains(reader));
            if (arrives) {
                member = true;
            } else if (leaves) {
                member = false;
                departure = op.seq();
            }
        }
        if (member) {
            return OptionalLong.of(chain.getLast().seq());
        }
        return departure == 0 ? OptionalLong.empty() : OptionalLong.of(departure);
    }

    /**
     * CNV-07, ADR 0056 (décisions 22 et 29) : le groupe tel qu'à la sortie de {@code reader}, rejoué jusqu'à l'opération
     * qui l'a fait partir ; vide si le journal ne dit pas ce départ (jamais membre, ou encore membre selon le journal) :
     * échec fermé.
     */
    public static Optional<GroupState> atDeparture(UserId reader, List<GroupOp> chain) {
        OptionalLong upTo = readableUpTo(reader, chain);
        if (upTo.isEmpty()) {
            return Optional.empty();
        }
        GroupState state =
                replay(chain.stream().filter(op -> op.seq() <= upTo.getAsLong()).toList());
        return state.isMember(reader) ? Optional.empty() : Optional.of(state);
    }

    /** CNV-06 : un non-membre ne doit pas apprendre que le groupe existe. */
    private static void requireMember(GroupState state, UserId actor) {
        if (!state.isMember(actor)) {
            throw new ConversationException.NotFound();
        }
    }

    private static UserId successor(Map<UserId, Long> arrivals) {
        return arrivals.entrySet().stream()
                .min(SENIORITY)
                .map(Map.Entry::getKey)
                .orElse(null);
    }
}
