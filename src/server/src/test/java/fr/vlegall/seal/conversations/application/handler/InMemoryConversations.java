package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.Conversation;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationType;
import fr.vlegall.seal.conversations.domain.model.DirectKey;
import fr.vlegall.seal.conversations.domain.model.GroupOp;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;
import fr.vlegall.seal.conversations.domain.model.GroupOpType;
import fr.vlegall.seal.conversations.domain.model.MemberProfile;
import fr.vlegall.seal.conversations.domain.model.MembershipPeriod;
import fr.vlegall.seal.conversations.domain.model.ReadState;
import fr.vlegall.seal.conversations.domain.model.SignedGroupOp;
import fr.vlegall.seal.conversations.domain.model.TestConversations;
import fr.vlegall.seal.conversations.domain.port.out.ActorCertificatePort;
import fr.vlegall.seal.conversations.domain.port.out.ConversationActivityPort;
import fr.vlegall.seal.conversations.domain.port.out.ConversationNotificationPort;
import fr.vlegall.seal.conversations.domain.port.out.ConversationRepository;
import fr.vlegall.seal.conversations.domain.port.out.FriendshipPort;
import fr.vlegall.seal.conversations.domain.port.out.GroupOpNotificationPort;
import fr.vlegall.seal.conversations.domain.port.out.GroupOpRepository;
import fr.vlegall.seal.conversations.domain.port.out.MemberDirectoryPort;
import fr.vlegall.seal.crypto.Ed25519;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

/** Doublures en mémoire des ports du contexte {@code conversations}, partagées par les tests de handlers. */
final class InMemoryConversations {

    static final Instant NOW = Instant.parse("2026-11-24T10:00:00Z");

    /** Ordre des {@code uuid} de PostgreSQL ({@link UserId#POSTGRES_ORDER}), appliqué aux identifiants de conversation. */
    private static final Comparator<UUID> UUID_ORDER = Comparator.comparing(UserId::new, UserId.POSTGRES_ORDER);

    final Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    final Map<ConversationId, Conversation> byId = new LinkedHashMap<>();
    private final Map<DirectKey, ConversationId> directs = new HashMap<>();
    private final Set<Set<UserId>> friendships = new HashSet<>();
    private final Map<UserId, MemberProfile> profiles = new HashMap<>();
    private long next = 1;

    /** CNV-04 : une annonce {@code conv.update}, avec les comptes prévenus. */
    record Notified(ConversationId conversation, Set<UserId> users) {}

    final List<Notified> notified = new ArrayList<>();

    ConversationNotificationPort notifications() {
        return (conversation, users) -> notified.add(new Notified(conversation, Set.copyOf(users)));
    }

    UserId person(String username) {
        UserId id = new UserId(UUID.randomUUID());
        profiles.put(id, new MemberProfile(id, username, "Nom " + username));
        byte[] serial = new byte[16];
        RANDOM.nextBytes(serial);
        identities.put(id, new Identity(Ed25519.generate(), serial));
        return id;
    }

    // --- GRP-10 : journal signé (ADR 0051) ---------------------------------------------------------------------

    private static final SecureRandom RANDOM = new SecureRandom();

    /** IK et certificat courant de chaque personne. */
    private record Identity(Ed25519.GeneratedKey ik, byte[] serial) {}

    /** Le numéro de série du certificat qui signe les opérations de {@code user}. */
    byte[] serialOf(UserId user) {
        return identities.get(user).serial().clone();
    }

    private final Map<UserId, Identity> identities = new HashMap<>();
    private final Set<UserId> revoked = new HashSet<>();
    private final Map<ConversationId, List<SignedGroupOp>> journals = new HashMap<>();

    /** GRP-10 : une annonce {@code group.op}, avec ses destinataires. */
    record Announced(Set<UserId> audience, SignedGroupOp op) {}

    final List<Announced> announced = new ArrayList<>();

    static List<UserId> sorted(UserId... users) {
        return Stream.of(users).sorted(UserId.POSTGRES_ORDER).toList();
    }

    void revoke(UserId user) {
        revoked.add(user);
    }

    /** ADR 0051 (décision 7) : un groupe dont le journal a disparu, comme ceux qu'a supprimés la migration V8. */
    void dropJournal(ConversationId group) {
        journals.remove(group);
    }

    List<SignedGroupOp> journal(ConversationId group) {
        return List.copyOf(journals.getOrDefault(group, List.of()));
    }

    /** L'opération suivante du journal de {@code group}, signée par l'IK de {@code actor}, datée de maintenant. */
    GroupOpSignature sign(UserId actor, ConversationId group, GroupOpType type, List<UserId> targets, String name) {
        return sign(actor, group, type, targets, name, Duration.ZERO);
    }

    /** Comme {@link #sign}, datée de maintenant plus {@code skew}. */
    GroupOpSignature sign(
            UserId actor, ConversationId group, GroupOpType type, List<UserId> targets, String name, Duration skew) {
        List<SignedGroupOp> chain = journals.getOrDefault(group, List.of());
        long seq = type == GroupOpType.CREATE ? 1 : chain.size() + 1;
        byte[] prevHash = chain.isEmpty() || type == GroupOpType.CREATE
                ? new byte[GroupOp.HASH_BYTES]
                : chain.getLast().op().hash();
        Identity identity = identities.get(actor);
        Instant at = NOW.plus(skew);
        byte[] signature;
        try {
            GroupOp op = new GroupOp(group, seq, prevHash, actor, identity.serial(), type, targets, name, at);
            signature = Ed25519.sign(identity.ik().privateKey(), op.encode());
        } catch (IllegalArgumentException malformed) {
            // Une action hors des bornes (nom vide, trop de membres) : le handler la refuse avant la signature.
            signature = new byte[SignedGroupOp.SIGNATURE_BYTES];
        }
        return new GroupOpSignature(seq, prevHash, identity.serial(), at, signature);
    }

    /**
     * ADR 0051, décision 1 : un identifiant de groupe UUIDv7 daté de maintenant, comme le tire le client ; croissant
     * d'un appel à l'autre (compteur dans {@code rand_a}), comme les identifiants de {@link ConversationRepository#nextId}.
     */
    ConversationId freshGroupId() {
        long msb = (NOW.toEpochMilli() << 16) | 0x7000L | (next++ & 0xFFF);
        long lsb = (RANDOM.nextLong() & 0x3FFF_FFFF_FFFF_FFFFL) | 0x8000_0000_0000_0000L;
        return new ConversationId(new UUID(msb, lsb));
    }

    GroupOpRepository journalRepository() {
        return new GroupOpRepository() {
            @Override
            public List<SignedGroupOp> chain(ConversationId id) {
                return journal(id);
            }

            /** Comme la base : jusqu'au dernier départ du lecteur, rien s'il est revenu ensuite ou n'est jamais parti. */
            @Override
            public Map<ConversationId, List<SignedGroupOp>> chainsUpToDeparture(
                    UserId reader, Collection<ConversationId> ids) {
                Map<ConversationId, List<SignedGroupOp>> chains = new HashMap<>();
                ids.stream().filter(journals::containsKey).forEach(id -> {
                    List<SignedGroupOp> chain = journal(id);
                    long departure = 0;
                    for (SignedGroupOp signed : chain) {
                        GroupOp op = signed.op();
                        boolean leaves =
                                op.type() == GroupOpType.LEAVE && op.actor().equals(reader)
                                        || op.type() == GroupOpType.REMOVE
                                                && op.targets().contains(reader);
                        boolean arrives = (op.type() == GroupOpType.CREATE || op.type() == GroupOpType.ADD)
                                && op.targets().contains(reader);
                        if (leaves) {
                            departure = op.seq();
                        } else if (arrives && departure > 0) {
                            departure = -1;
                        }
                    }
                    long upTo = departure;
                    if (upTo > 0) {
                        chains.put(
                                id,
                                chain.stream()
                                        .filter(signed -> signed.op().seq() <= upTo)
                                        .toList());
                    }
                });
                return chains;
            }

            @Override
            public List<ConversationId> actedIn(UserId actor, UserId reader) {
                return journals.entrySet().stream()
                        .filter(entry -> entry.getValue().stream()
                                .anyMatch(signed -> signed.op().actor().equals(actor)))
                        .filter(entry -> entry.getValue().stream()
                                .anyMatch(signed -> signed.op().targets().contains(reader)))
                        .map(Map.Entry::getKey)
                        .toList();
            }

            @Override
            public boolean keep(SignedGroupOp signed) {
                List<SignedGroupOp> chain =
                        journals.computeIfAbsent(signed.op().conversationId(), id -> new ArrayList<>());
                if (signed.op().seq() != chain.size() + 1) {
                    return false;
                }
                chain.add(signed);
                return true;
            }
        };
    }

    ActorCertificatePort certificates() {
        return new ActorCertificatePort() {
            @Override
            public Optional<byte[]> identityKey(UserId owner, byte[] serial, Instant at) {
                return Optional.ofNullable(identities.get(owner))
                        .filter(identity -> Arrays.equals(identity.serial(), serial) && !revoked.contains(owner))
                        .map(identity -> identity.ik().publicKey());
            }

            @Override
            public boolean revoked(UserId owner, byte[] serial) {
                return revoked.contains(owner)
                        && Optional.ofNullable(identities.get(owner))
                                .map(identity -> Arrays.equals(identity.serial(), serial))
                                .orElse(false);
            }
        };
    }

    GroupOpNotificationPort opNotifications() {
        return (audience, op) -> announced.add(new Announced(Set.copyOf(audience), op));
    }

    GroupOps groupOps() {
        return new GroupOps(journalRepository(), certificates(), opNotifications(), clock);
    }

    void befriend(UserId a, UserId b) {
        friendships.add(Set.of(a, b));
    }

    void unfriend(UserId a, UserId b) {
        friendships.remove(Set.of(a, b));
    }

    void deactivate(UserId user) {
        profiles.remove(user);
    }

    ConversationRepository repository() {
        return new ConversationRepository() {
            @Override
            public boolean createDirect(DirectKey key, UserId a, UserId b, Instant at) {
                if (directs.containsKey(key)) {
                    return false;
                }
                ConversationId id = new ConversationId(new UUID(0L, next++));
                byId.put(id, TestConversations.direct(id, a, b, at));
                directs.put(key, id);
                return true;
            }

            @Override
            public Optional<Conversation> findDirect(DirectKey key) {
                return Optional.ofNullable(directs.get(key)).map(byId::get);
            }

            @Override
            public boolean createGroup(Conversation group) {
                return byId.putIfAbsent(group.id(), group) == null;
            }

            @Override
            public Optional<Conversation> findForMember(ConversationId id, UserId member) {
                return Optional.ofNullable(byId.get(id)).filter(c -> c.isActiveMember(member));
            }

            @Override
            public Optional<Conversation> findForReader(ConversationId id, UserId reader) {
                return Optional.ofNullable(byId.get(id)).filter(c -> isReader(c, reader));
            }

            @Override
            public Optional<Conversation> lockForMember(ConversationId id, UserId member) {
                return findForMember(id, member);
            }

            /** Comme la base : un départ note son {@code leftSeq} ; une arrivée ou un retour ouvre une appartenance. */
            @Override
            public void save(Conversation before, Conversation after, Instant at) {
                before.activeMembers().stream()
                        .filter(member -> !after.isActiveMember(member.user()))
                        .forEach(member -> leftSeqs.put(List.of(after.id(), member.user()), after.lastServerSeq()));
                // Un nouveau venu ou un retour arrive au numéro courant.
                after.activeMembers().stream()
                        .filter(member -> !before.isActiveMember(member.user()))
                        .forEach(member -> {
                            leftSeqs.remove(List.of(after.id(), member.user()));
                            joinedSeqs.put(List.of(after.id(), member.user()), after.lastServerSeq());
                        });
                byId.put(after.id(), after);
            }

            @Override
            public List<Conversation> pageForMember(UserId member, Optional<ConversationId> after, int limit) {
                return byId.values().stream()
                        .filter(c -> isReader(c, member))
                        .filter(c -> after.map(a -> UUID_ORDER.compare(c.id().value(), a.value()) > 0)
                                .orElse(true))
                        .sorted(Comparator.comparing(c -> c.id().value(), UUID_ORDER))
                        .limit(limit)
                        .toList();
            }

            @Override
            public boolean shareActiveGroup(UserId a, UserId b) {
                return byId.values().stream()
                        .anyMatch(
                                c -> c.type() == ConversationType.GROUP && c.isActiveMember(a) && c.isActiveMember(b));
            }

            /**
             * Le domaine ne garde pas les anciens membres : la doublure ne couvre que les actifs, pour qui la date
             * d'émission ne compte pas ; les anciens membres (ADR 0061, décisions 2 et 15) sont éprouvés par CertificatesIT.
             */
            @Override
            public boolean everShared(UserId caller, UserId owner, java.time.Instant issuedAt) {
                return byId.values().stream().anyMatch(c -> c.isActiveMember(caller) && c.isActiveMember(owner));
            }

            @Override
            public Set<UserId> contactsOf(UserId user) {
                return byId.values().stream()
                        .filter(c -> c.isActiveMember(user))
                        .flatMap(c -> c.memberIds().stream())
                        .filter(member -> !member.equals(user))
                        .collect(java.util.stream.Collectors.toUnmodifiableSet());
            }

            @Override
            public Map<UserId, ConversationId> directsWith(UserId user, Collection<UserId> others) {
                Map<UserId, ConversationId> found = new HashMap<>();
                others.forEach(other -> Optional.ofNullable(directs.get(DirectKey.of(user, other)))
                        .ifPresent(id -> found.put(other, id)));
                return found;
            }

            @Override
            public long allocateServerSeq(ConversationId id) {
                Conversation c = byId.get(id);
                Conversation next = new Conversation(
                        c.id(),
                        c.type(),
                        c.name(),
                        c.createdBy(),
                        c.createdAt(),
                        c.lastServerSeq() + 1,
                        c.activeMembers());
                byId.put(id, next);
                return next.lastServerSeq();
            }

            @Override
            public Map<ConversationId, ReadState> readStates(UserId member, Collection<ConversationId> ids) {
                Map<ConversationId, ReadState> states = new HashMap<>();
                // Comme la base : un état par conversation où le membre est actif, ou groupe qu'il a quitté (CNV-07).
                ids.stream()
                        .filter(id -> findForReader(id, member).isPresent())
                        .forEach(id -> states.put(
                                id,
                                new ReadState(
                                        joinedSeqs.getOrDefault(List.of(id, member), 0L),
                                        readPointers.getOrDefault(List.of(id, member), 0L),
                                        byId.get(id).isActiveMember(member)
                                                ? OptionalLong.empty()
                                                : OptionalLong.of(leftSeqs.get(List.of(id, member))))));
                return states;
            }

            @Override
            public boolean markRead(ConversationId id, UserId member, long upToServerSeq) {
                Optional<Conversation> conversation = findForMember(id, member);
                conversation.ifPresent(c ->
                        readPointers.merge(List.of(id, member), Math.min(upToServerSeq, c.lastServerSeq()), Math::max));
                return conversation.isPresent();
            }

            @Override
            public Map<ConversationId, List<MembershipPeriod>> periods(Collection<ConversationId> ids) {
                // Comme la base, pour la dernière appartenance de chacun : membres actifs et anciens membres.
                Map<ConversationId, List<MembershipPeriod>> periods = new HashMap<>();
                ids.stream().filter(byId::containsKey).forEach(id -> {
                    List<MembershipPeriod> list = new ArrayList<>();
                    byId.get(id)
                            .activeMembers()
                            .forEach(member -> list.add(new MembershipPeriod(
                                    member.user(),
                                    joinedSeqs.getOrDefault(List.of(id, member.user()), 0L),
                                    OptionalLong.empty())));
                    leftSeqs.forEach((key, left) -> {
                        if (key.getFirst().equals(id)) {
                            UserId user = (UserId) key.get(1);
                            list.add(new MembershipPeriod(
                                    user, joinedSeqs.getOrDefault(List.of(id, user), 0L), OptionalLong.of(left)));
                        }
                    });
                    periods.put(id, list);
                });
                return periods;
            }

            @Override
            public boolean activeInGroup(UserId user) {
                throw new UnsupportedOperationException("ACC-07 : testé en intégration");
            }
        };
    }

    /** CNV-07 : membre actif, ou ancien membre d'un groupe. */
    private boolean isReader(Conversation conversation, UserId user) {
        return conversation.isActiveMember(user)
                || conversation.type() == ConversationType.GROUP
                        && leftSeqs.containsKey(List.of(conversation.id(), user));
    }

    /** CNV-07 : {@code serverSeq} du départ, par conversation et ancien membre. */
    final Map<List<Object>, Long> leftSeqs = new HashMap<>();

    /** GRP-05 : {@code serverSeq} d'arrivée, par conversation et membre (0 par défaut). */
    final Map<List<Object>, Long> joinedSeqs = new HashMap<>();

    /** CNV-08 : pointeurs de lecture, par conversation et membre. */
    final Map<List<Object>, Long> readPointers = new HashMap<>();

    FriendshipPort friendshipPort() {
        return new FriendshipPort() {
            @Override
            public boolean areAllFriends(UserId user, Collection<UserId> others) {
                return others.stream()
                        .allMatch(other -> !user.equals(other) && friendships.contains(Set.of(user, other)));
            }
        };
    }

    MemberDirectoryPort directory() {
        return new MemberDirectoryPort() {
            @Override
            public List<MemberProfile> activeProfiles(Collection<UserId> users) {
                return users.stream()
                        .map(profiles::get)
                        .filter(Objects::nonNull)
                        .toList();
            }

            @Override
            public Set<UserId> closedAmong(Collection<UserId> users) {
                return Set.of();
            }
        };
    }

    ConversationActivityPort activity() {
        return (member, conversations) -> Map.of();
    }

    ActiveFriends activeFriends() {
        return new ActiveFriends(friendshipPort(), directory());
    }

    ConversationSummaries summaries() {
        return new ConversationSummaries(directory(), activity(), repository(), journalRepository());
    }
}
