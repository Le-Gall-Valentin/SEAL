package fr.vlegall.seal.conversations.infrastructure.persistence.adapter;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.Conversation;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationType;
import fr.vlegall.seal.conversations.domain.model.DirectKey;
import fr.vlegall.seal.conversations.domain.model.GroupName;
import fr.vlegall.seal.conversations.domain.model.Member;
import fr.vlegall.seal.conversations.domain.model.MembershipPeriod;
import fr.vlegall.seal.conversations.domain.model.ReadState;
import fr.vlegall.seal.conversations.domain.model.Role;
import fr.vlegall.seal.conversations.domain.port.out.ConversationRepository;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** {@code conversations} et {@code conversation_members} par {@link JdbcClient} ; SQL constant et paramétré (A05). */
@Component
public class ConversationRepositoryAdapter implements ConversationRepository {

    private static final String COLUMNS = "c.id, c.type, c.name, c.created_by, c.created_at, c.last_server_seq";

    /** CNV-01 : la directe et ses deux membres en une instruction ; rien si la clé existe déjà (index unique). */
    private static final String CREATE_DIRECT = "WITH created AS (INSERT INTO conversations"
            + " (type, direct_key, created_by, created_at) VALUES ('DIRECT', :key, :a, :at)"
            + " ON CONFLICT (direct_key) DO NOTHING RETURNING id)"
            + " INSERT INTO conversation_members (conversation_id, user_id, role, joined_at, joined_seq)"
            + " SELECT created.id, v.member, 'MEMBER', :at, 0 FROM created"
            + " CROSS JOIN (VALUES (CAST(:a AS uuid)), (CAST(:b AS uuid))) AS v(member)";

    /** CNV-06 : la conversation seulement si {@code :member} en est membre actif. */
    private static final String FOR_MEMBER = "SELECT " + COLUMNS + " FROM conversations c WHERE c.id = :id"
            + " AND EXISTS (SELECT 1 FROM conversation_members m WHERE m.conversation_id = c.id"
            + " AND m.user_id = :member AND m.left_at IS NULL)";

    /** CNV-04 : appartenances actives de {@code :member}, après {@code :after}, triées par identifiant. */
    private static final String PAGE = "SELECT " + COLUMNS + " FROM conversations c"
            + " JOIN conversation_members m ON m.conversation_id = c.id"
            + " WHERE m.user_id = :member AND (m.left_at IS NULL OR c.type = 'GROUP')"
            + " AND (CAST(:after AS uuid) IS NULL OR c.id > CAST(:after AS uuid)) ORDER BY c.id LIMIT :limit";

    /** CNV-07 : membre actif, ou ancien membre d'un groupe. */
    private static final String FOR_READER = "SELECT " + COLUMNS + " FROM conversations c WHERE c.id = :id"
            + " AND EXISTS (SELECT 1 FROM conversation_members m WHERE m.conversation_id = c.id"
            + " AND m.user_id = :member AND (m.left_at IS NULL OR c.type = 'GROUP'))";

    private static final String ACTIVE_MEMBERS = "SELECT conversation_id, user_id, role, joined_at"
            + " FROM conversation_members WHERE conversation_id IN (:ids) AND left_at IS NULL"
            + " ORDER BY joined_at, user_id";

    /**
     * GRP-03 : tous les arrivants d'une écriture en une instruction ({@code unnest}). Un arrivant lit à partir de son
     * arrivée ({@code last_read_seq}, CNV-04) ; un ancien membre qui revient retrouve sa ligne, remise à neuf. Un membre
     * encore actif garde la sienne, même vu d'un état périmé.
     */
    private static final String JOIN = "INSERT INTO conversation_members"
            + " (conversation_id, user_id, role, joined_at, joined_seq, last_read_seq)"
            + " SELECT :id, m.user_id, m.role, m.joined_at, :seq, :seq FROM unnest(CAST(:users AS uuid[]),"
            + " CAST(:roles AS text[]), CAST(:joinedAts AS timestamptz[])) AS m(user_id, role, joined_at)"
            + " ON CONFLICT (conversation_id, user_id) DO UPDATE SET role = EXCLUDED.role,"
            + " joined_at = EXCLUDED.joined_at, joined_seq = EXCLUDED.joined_seq, left_at = NULL, left_seq = NULL,"
            + " last_read_seq = EXCLUDED.joined_seq WHERE conversation_members.left_at IS NOT NULL";

    /**
     * ADR 0046 (point 4) : un arrivant qui revient sans qu'aucun message ait été envoyé depuis son départ retrouve sa
     * période, close au même {@code serverSeq} : une période vide [N, N] se fond dans la suivante.
     */
    private static final String REOPEN_PERIODS = "UPDATE membership_periods p SET left_seq = NULL"
            + " WHERE p.conversation_id = :id AND p.left_seq = :seq AND p.user_id = ANY(CAST(:users AS uuid[]))"
            + " AND NOT EXISTS (SELECT 1 FROM membership_periods o WHERE o.conversation_id = p.conversation_id"
            + " AND o.user_id = p.user_id AND o.left_seq IS NULL)";

    /** ADR 0046 (point 4) : une période ouverte par arrivant qui n'en a pas déjà une. */
    private static final String OPEN_PERIODS = "INSERT INTO membership_periods (conversation_id, user_id, joined_seq)"
            + " SELECT :id, u.user_id, :seq FROM unnest(CAST(:users AS uuid[])) AS u(user_id)"
            + " WHERE NOT EXISTS (SELECT 1 FROM membership_periods o WHERE o.conversation_id = :id"
            + " AND o.user_id = u.user_id AND o.left_seq IS NULL) ON CONFLICT DO NOTHING";

    private final JdbcClient jdbc;

    public ConversationRepositoryAdapter(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public boolean createDirect(DirectKey key, UserId a, UserId b, Instant at) {
        boolean created = jdbc.sql(CREATE_DIRECT)
                        .param("key", key.value())
                        .param("a", a.value())
                        .param("b", b.value())
                        .param("at", Timestamp.from(at))
                        .update()
                > 0;
        if (created) {
            // ADR 0046 (point 4) : la période de chacun des deux membres.
            jdbc.sql("INSERT INTO membership_periods (conversation_id, user_id, joined_seq)"
                            + " SELECT m.conversation_id, m.user_id, m.joined_seq FROM conversation_members m"
                            + " JOIN conversations c ON c.id = m.conversation_id WHERE c.direct_key = :key")
                    .param("key", key.value())
                    .update();
        }
        return created;
    }

    @Override
    public Optional<Conversation> findDirect(DirectKey key) {
        List<Row> rows = jdbc.sql("SELECT " + COLUMNS + " FROM conversations c WHERE c.direct_key = :key")
                .param("key", key.value())
                .query(ConversationRepositoryAdapter::row)
                .list();
        return withMembers(rows).stream().findFirst();
    }

    @Override
    public boolean createGroup(Conversation group) {
        int created = jdbc.sql(
                        "INSERT INTO conversations (id, type, name, created_by, created_at) VALUES (:id, 'GROUP',"
                                + " :name, :createdBy, :at) ON CONFLICT (id) DO NOTHING")
                .param("id", group.id().value())
                .param("name", group.name().map(GroupName::value).orElseThrow())
                .param("createdBy", group.createdBy().value())
                .param("at", Timestamp.from(group.createdAt()))
                .update();
        if (created == 0) {
            return false;
        }
        join(group.id(), group.activeMembers(), group.lastServerSeq());
        return true;
    }

    @Override
    public Optional<Conversation> findForMember(ConversationId id, UserId member) {
        return forMember(FOR_MEMBER, id, member);
    }

    @Override
    public Optional<Conversation> findForReader(ConversationId id, UserId reader) {
        return forUser(FOR_READER, id, reader);
    }

    @Override
    public Optional<Conversation> lockForMember(ConversationId id, UserId member) {
        return forMember(FOR_MEMBER + " FOR UPDATE OF c", id, member);
    }

    @Override
    public void save(Conversation before, Conversation after, Instant at) {
        if (!before.name().equals(after.name())) {
            jdbc.sql("UPDATE conversations SET name = :name WHERE id = :id")
                    .param("name", after.name().map(GroupName::value).orElse(null), Types.VARCHAR)
                    .param("id", after.id().value())
                    .update();
        }
        Map<UserId, Member> was = byUser(before);
        Map<UserId, Member> now = byUser(after);
        was.keySet().stream().filter(user -> !now.containsKey(user)).forEach(user -> depart(after, user, at));
        join(
                after.id(),
                now.values().stream()
                        .filter(member -> !was.containsKey(member.user()))
                        .toList(),
                after.lastServerSeq());
        now.values().forEach(member -> {
            Member previous = was.get(member.user());
            if (previous != null && previous.role() != member.role()) {
                jdbc.sql("UPDATE conversation_members SET role = :role WHERE conversation_id = :id AND user_id = :user")
                        .param("role", member.role().name())
                        .param("id", after.id().value())
                        .param("user", member.user().value())
                        .update();
            }
        });
    }

    @Override
    public List<Conversation> pageForMember(UserId member, Optional<ConversationId> after, int limit) {
        List<Row> rows = jdbc.sql(PAGE)
                .param("member", member.value())
                .param("after", after.map(ConversationId::value).orElse(null), Types.OTHER)
                .param("limit", limit)
                .query(ConversationRepositoryAdapter::row)
                .list();
        return withMembers(rows);
    }

    @Override
    public boolean shareActiveGroup(UserId a, UserId b) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM conversation_members x JOIN conversation_members y"
                        + " ON x.conversation_id = y.conversation_id JOIN conversations c ON c.id = x.conversation_id"
                        + " WHERE x.user_id = :a AND y.user_id = :b AND c.type = 'GROUP'"
                        + " AND x.left_at IS NULL AND y.left_at IS NULL)")
                .param("a", a.value())
                .param("b", b.value())
                .query(Boolean.class)
                .single();
    }

    @Override
    public boolean everShared(UserId caller, UserId owner, Instant issuedAt) {
        // ADR 0046 (point 7) : une période du titulaire qui recoupe ce que voit l'appelant. ADR 0061 (décision 2) : un
        // ancien membre voit ]joinedSeq, leftSeq] de sa dernière appartenance (ADR 0056, décision 9), si elle n'est
        // pas vide ; un titulaire arrivé après son départ reste inconnu (API-01). Décision 15 : et seulement un
        // certificat émis avant son départ.
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM conversation_members x JOIN membership_periods p"
                        + " ON p.conversation_id = x.conversation_id"
                        + " WHERE x.user_id = :caller AND p.user_id = :owner"
                        + " AND (x.left_at IS NULL OR x.left_seq > x.joined_seq)"
                        + " AND (p.left_seq IS NULL OR p.left_seq > x.joined_seq)"
                        + " AND (x.left_at IS NULL OR p.joined_seq < x.left_seq)"
                        + " AND (x.left_at IS NULL OR :issued <= x.left_at))")
                .param("caller", caller.value())
                .param("owner", owner.value())
                .param("issued", Timestamp.from(issuedAt))
                .query(Boolean.class)
                .single();
    }

    @Override
    public Set<UserId> contactsOf(UserId user) {
        return jdbc
                .sql("SELECT DISTINCT y.user_id FROM conversation_members x JOIN conversation_members y"
                        + " ON x.conversation_id = y.conversation_id WHERE x.user_id = :user AND x.left_at IS NULL"
                        + " AND y.left_at IS NULL AND y.user_id <> :user")
                .param("user", user.value())
                .query(UUID.class)
                .list()
                .stream()
                .map(UserId::new)
                .collect(Collectors.toUnmodifiableSet());
    }

    @Override
    public Map<UserId, ConversationId> directsWith(UserId user, Collection<UserId> others) {
        Map<String, UserId> byKey = new HashMap<>();
        others.forEach(other -> byKey.put(DirectKey.of(user, other).value(), other));
        if (byKey.isEmpty()) {
            return Map.of();
        }
        Map<UserId, ConversationId> directs = new HashMap<>();
        jdbc.sql("SELECT id, direct_key FROM conversations WHERE direct_key IN (:keys)")
                .param("keys", List.copyOf(byKey.keySet()))
                .query((rs, number) -> directs.put(
                        byKey.get(rs.getString("direct_key")), new ConversationId(rs.getObject("id", UUID.class))))
                .list();
        return directs;
    }

    @Override
    public long allocateServerSeq(ConversationId id) {
        return jdbc.sql("UPDATE conversations SET last_server_seq = last_server_seq + 1 WHERE id = :id"
                        + " RETURNING last_server_seq")
                .param("id", id.value())
                .query(Long.class)
                .single();
    }

    @Override
    public Map<ConversationId, ReadState> readStates(UserId member, Collection<ConversationId> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<ConversationId, ReadState> states = new HashMap<>();
        jdbc.sql("SELECT m.conversation_id, m.joined_seq, m.last_read_seq, m.left_seq FROM conversation_members m"
                        + " JOIN conversations c ON c.id = m.conversation_id WHERE m.user_id = :member"
                        + " AND (m.left_at IS NULL OR c.type = 'GROUP') AND m.conversation_id IN (:ids)")
                .param("member", member.value())
                .param("ids", ids.stream().map(ConversationId::value).toList())
                .query((rs, number) -> {
                    Long left = rs.getObject("left_seq", Long.class);
                    return states.put(
                            new ConversationId(rs.getObject("conversation_id", UUID.class)),
                            new ReadState(
                                    rs.getLong("joined_seq"),
                                    rs.getLong("last_read_seq"),
                                    left == null ? OptionalLong.empty() : OptionalLong.of(left)));
                })
                .list();
        return states;
    }

    /** CNV-08 en P0 : jamais en arrière, jamais au-delà du dernier message. */
    @Override
    public boolean markRead(ConversationId id, UserId member, long upToServerSeq) {
        return jdbc.sql("UPDATE conversation_members m SET last_read_seq = GREATEST(m.last_read_seq,"
                                + " LEAST(:upTo, c.last_server_seq)) FROM conversations c WHERE c.id = m.conversation_id"
                                + " AND m.conversation_id = :id AND m.user_id = :member AND m.left_at IS NULL")
                        .param("upTo", upToServerSeq)
                        .param("id", id.value())
                        .param("member", member.value())
                        .update()
                > 0;
    }

    @Override
    public Map<ConversationId, List<MembershipPeriod>> periods(Collection<ConversationId> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<ConversationId, List<MembershipPeriod>> periods = new HashMap<>();
        jdbc.sql("SELECT conversation_id, user_id, joined_seq, left_seq FROM membership_periods"
                        + " WHERE conversation_id IN (:ids) ORDER BY joined_seq, user_id")
                .param("ids", ids.stream().map(ConversationId::value).toList())
                .query((rs, number) -> {
                    Long left = rs.getObject("left_seq", Long.class);
                    return periods.computeIfAbsent(
                                    new ConversationId(rs.getObject("conversation_id", UUID.class)),
                                    key -> new ArrayList<>())
                            .add(new MembershipPeriod(
                                    new UserId(rs.getObject("user_id", UUID.class)),
                                    rs.getLong("joined_seq"),
                                    left == null ? OptionalLong.empty() : OptionalLong.of(left)));
                })
                .list();
        return periods;
    }

    /**
     * CNV-06 : l'appartenance est revérifiée sur les membres relus. Sous READ COMMITTED, le {@code EXISTS} de
     * {@link #FOR_MEMBER} voit l'instantané d'avant l'attente du verrou : un membre exclu pendant qu'il attendait
     * passerait ; la lecture des membres, faite après, voit l'exclusion.
     */
    private Optional<Conversation> forMember(String sql, ConversationId id, UserId member) {
        return forUser(sql, id, member).filter(conversation -> conversation.isActiveMember(member));
    }

    private Optional<Conversation> forUser(String sql, ConversationId id, UserId user) {
        List<Row> rows = jdbc.sql(sql)
                .param("id", id.value())
                .param("member", user.value())
                .query(ConversationRepositoryAdapter::row)
                .list();
        return withMembers(rows).stream().findFirst();
    }

    /** Les tableaux passent en texte, convertis par PostgreSQL ; un tableau n'est pas développé en liste. */
    private void join(ConversationId id, List<Member> members, long seq) {
        if (members.isEmpty()) {
            return;
        }
        String[] users = members.stream().map(m -> m.user().value().toString()).toArray(String[]::new);
        jdbc.sql(JOIN)
                .param("id", id.value())
                .param("users", users)
                .param("roles", members.stream().map(m -> m.role().name()).toArray(String[]::new))
                .param(
                        "joinedAts",
                        members.stream().map(m -> m.joinedAt().toString()).toArray(String[]::new))
                .param("seq", seq)
                .update();
        jdbc.sql(REOPEN_PERIODS)
                .param("id", id.value())
                .param("users", users)
                .param("seq", seq)
                .update();
        jdbc.sql(OPEN_PERIODS)
                .param("id", id.value())
                .param("users", users)
                .param("seq", seq)
                .update();
    }

    /** GRP-03 : la ligne quittée perd le rôle d'administrateur, que la succession a transmis. */
    private void depart(Conversation conversation, UserId user, Instant at) {
        jdbc.sql("UPDATE conversation_members SET left_at = :at, left_seq = :seq, role = 'MEMBER'"
                        + " WHERE conversation_id = :id AND user_id = :user AND left_at IS NULL")
                .param("at", Timestamp.from(at))
                .param("seq", conversation.lastServerSeq())
                .param("id", conversation.id().value())
                .param("user", user.value())
                .update();
        jdbc.sql("UPDATE membership_periods SET left_seq = :seq"
                        + " WHERE conversation_id = :id AND user_id = :user AND left_seq IS NULL")
                .param("seq", conversation.lastServerSeq())
                .param("id", conversation.id().value())
                .param("user", user.value())
                .update();
    }

    /** Une seule lecture des membres pour toutes les conversations lues (pas de N+1). */
    private List<Conversation> withMembers(List<Row> rows) {
        if (rows.isEmpty()) {
            return List.of();
        }
        Map<UUID, List<Member>> members = jdbc
                .sql(ACTIVE_MEMBERS)
                .param("ids", rows.stream().map(Row::id).toList())
                .query((rs, number) -> new MemberRow(
                        rs.getObject("conversation_id", UUID.class),
                        new Member(
                                new UserId(rs.getObject("user_id", UUID.class)),
                                Role.valueOf(rs.getString("role")),
                                rs.getTimestamp("joined_at").toInstant())))
                .list()
                .stream()
                .collect(Collectors.groupingBy(
                        MemberRow::conversation, Collectors.mapping(MemberRow::member, Collectors.toList())));
        return rows.stream()
                .map(row -> new Conversation(
                        new ConversationId(row.id()),
                        row.type(),
                        Optional.ofNullable(row.name()).map(GroupName::new),
                        new UserId(row.createdBy()),
                        row.createdAt(),
                        row.lastServerSeq(),
                        members.getOrDefault(row.id(), List.of())))
                .toList();
    }

    private static Map<UserId, Member> byUser(Conversation conversation) {
        return conversation.activeMembers().stream().collect(Collectors.toMap(Member::user, Function.identity()));
    }

    private static Row row(ResultSet rs, int number) throws SQLException {
        return new Row(
                rs.getObject("id", UUID.class),
                ConversationType.valueOf(rs.getString("type")),
                rs.getString("name"),
                rs.getObject("created_by", UUID.class),
                rs.getTimestamp("created_at").toInstant(),
                rs.getLong("last_server_seq"));
    }

    /** Membre actif lu avec sa conversation. */
    private record MemberRow(UUID conversation, Member member) {}

    /** Ligne de {@code conversations}, avant la lecture de ses membres. */
    private record Row(
            UUID id, ConversationType type, String name, UUID createdBy, Instant createdAt, long lastServerSeq) {}

    @Override
    public boolean activeInGroup(UserId user) {
        return jdbc.sql(
                        "SELECT EXISTS (SELECT 1 FROM conversation_members m JOIN conversations c"
                                + " ON c.id = m.conversation_id WHERE m.user_id = :user AND c.type = 'GROUP' AND m.left_at IS NULL)")
                .param("user", user.value())
                .query(Boolean.class)
                .single();
    }
}
