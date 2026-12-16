package fr.vlegall.seal.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.GroupName;
import fr.vlegall.seal.conversations.domain.model.GroupOp;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;
import fr.vlegall.seal.conversations.domain.model.GroupOpType;
import fr.vlegall.seal.conversations.domain.model.SignedGroupOp;
import fr.vlegall.seal.crypto.Ed25519;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Stream;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * GRP-10, ADR 0051 : les actions de groupe d'un test d'intégration, signées comme le ferait le client. Chaque compte
 * reçoit à son premier usage une IK et un certificat en base ; chaque opération reprend la fin du journal
 * ({@code group_ops}) et se date de l'horloge du serveur.
 */
public final class TestGroups {

    private static final String CONVERSATIONS = "/api/v1/conversations";
    private static final SecureRandom RANDOM = new SecureRandom();

    /** IK d'un compte de test et numéro de série de son certificat. */
    public record Signer(UUID user, Ed25519.GeneratedKey ik, byte[] serial) {}

    private final MockMvc mvc;
    private final JdbcClient jdbc;
    private final Clock clock;
    private final Map<UUID, Signer> signers = new ConcurrentHashMap<>();

    public TestGroups(MockMvc mvc, JdbcClient jdbc, Clock clock) {
        this.mvc = mvc;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** Pour les tests qui appellent les cas d'usage sans HTTP : seuls {@link #signature} et {@link #newId} servent. */
    public TestGroups(JdbcClient jdbc, Clock clock) {
        this(null, jdbc, clock);
    }

    /** L'opération suivante de {@code group}, signée par {@code actor}, telle qu'un cas d'usage la reçoit. */
    public GroupOpSignature signature(UUID actor, UUID group, GroupOpType type, List<UUID> targets, String name) {
        Map<String, Object> op = op(actor, group, type, targets, name);
        return new GroupOpSignature(
                (Long) op.get("seq"),
                Base64Url.decode((String) op.get("prevHash")),
                Base64Url.decode((String) op.get("actorCertSerial")),
                Instant.parse((String) op.get("at")),
                Base64Url.decode((String) op.get("signature")));
    }

    /** L'IK certifiée de {@code user}, créée au premier appel. */
    public Signer signer(UUID user) {
        return signers.computeIfAbsent(user, id -> {
            Ed25519.GeneratedKey ik = Ed25519.generate();
            return new Signer(id, ik, TestMessages.certify(jdbc, id, ik.publicKey()));
        });
    }

    /** ADR 0051, décision 1 : un identifiant de groupe UUIDv7 daté de l'horloge du serveur. */
    public UUID newId() {
        long msb = (clock.millis() << 16) | 0x7000L | RANDOM.nextInt(0x1000);
        long lsb = (RANDOM.nextLong() & 0x3FFF_FFFF_FFFF_FFFFL) | 0x8000_0000_0000_0000L;
        return new UUID(msb, lsb);
    }

    /**
     * {@code op} de l'opération suivante du journal de {@code group}, signée par {@code actor}. Une action hors des
     * bornes (nom refusé, trop de membres) reçoit une signature nulle : le serveur la refuse avant de la vérifier.
     */
    public Map<String, Object> op(UUID actor, UUID group, GroupOpType type, List<UUID> targets, String name) {
        Signer signer = signer(actor);
        long seq = 1;
        byte[] prevHash = new byte[GroupOp.HASH_BYTES];
        if (type != GroupOpType.CREATE) {
            Optional<Map<String, Object>> last = jdbc.sql(
                            "SELECT seq, op_hash FROM group_ops WHERE conversation_id = ? ORDER BY seq DESC LIMIT 1")
                    .param(group)
                    .query((rs, row) -> Map.<String, Object>of("seq", rs.getLong(1), "hash", rs.getBytes(2)))
                    .optional();
            if (last.isPresent()) {
                seq = (Long) last.get().get("seq") + 1;
                prevHash = (byte[]) last.get().get("hash");
            }
        }
        Instant at = clock.instant().truncatedTo(ChronoUnit.MILLIS);
        byte[] signature;
        try {
            GroupOp op = new GroupOp(
                    new ConversationId(group),
                    seq,
                    prevHash,
                    new UserId(actor),
                    signer.serial(),
                    type,
                    targets.stream()
                            .distinct()
                            .map(UserId::new)
                            .sorted(UserId.POSTGRES_ORDER)
                            .toList(),
                    signedName(name),
                    at);
            signature = Ed25519.sign(signer.ik().privateKey(), op.encode());
        } catch (IllegalArgumentException outOfBounds) {
            signature = new byte[SignedGroupOp.SIGNATURE_BYTES];
        }
        Map<String, Object> op = new HashMap<>();
        op.put("seq", seq);
        op.put("prevHash", Base64Url.encode(prevHash));
        op.put("actorCertSerial", Base64Url.encode(signer.serial()));
        op.put("at", at.toString());
        op.put("signature", Base64Url.encode(signature));
        return op;
    }

    /** {@code POST /group}, avec un identifiant neuf et l'opération CREATE signée. */
    public ResultActions create(TestAccount caller, String name, List<UUID> members) throws Exception {
        return create(caller, newId(), name, members);
    }

    public ResultActions create(TestAccount caller, UUID id, String name, List<UUID> members) throws Exception {
        List<UUID> targets =
                Stream.concat(members.stream(), Stream.of(caller.id)).toList();
        Map<String, Object> body = new HashMap<>();
        body.put("conversationId", id);
        body.put("name", name);
        body.put("memberIds", members);
        body.put("op", op(caller.id, id, GroupOpType.CREATE, targets, name));
        return mvc.perform(caller.unsafe(post(CONVERSATIONS + "/group"), body));
    }

    /** {@code POST /{id}/members}, avec l'opération ADD signée. */
    public ResultActions add(TestAccount caller, UUID group, List<UUID> userIds) throws Exception {
        return mvc.perform(caller.unsafe(
                post(CONVERSATIONS + "/" + group + "/members"),
                Map.of("userIds", userIds, "op", op(caller.id, group, GroupOpType.ADD, userIds, ""))));
    }

    /** {@code DELETE /{id}/members/{userId}}, avec l'opération REMOVE signée. */
    public ResultActions remove(TestAccount caller, UUID group, UUID target) throws Exception {
        return mvc.perform(caller.unsafe(
                delete(CONVERSATIONS + "/" + group + "/members/" + target),
                Map.of("op", op(caller.id, group, GroupOpType.REMOVE, List.of(target), ""))));
    }

    /** {@code POST /{id}/leave}, avec l'opération LEAVE signée. */
    public ResultActions leave(TestAccount caller, UUID group) throws Exception {
        return mvc.perform(caller.unsafe(
                post(CONVERSATIONS + "/" + group + "/leave"),
                Map.of("op", op(caller.id, group, GroupOpType.LEAVE, List.of(), ""))));
    }

    /** {@code PATCH /{id}}, avec l'opération RENAME signée. */
    public ResultActions rename(TestAccount caller, UUID group, String name) throws Exception {
        return mvc.perform(caller.unsafe(
                patch(CONVERSATIONS + "/" + group),
                Map.of("name", name, "op", op(caller.id, group, GroupOpType.RENAME, List.of(), name))));
    }

    /**
     * GRP-12 : écrit le CREATE signé d'un groupe inséré par {@link TestRelations#group} (nom « Ski », {@code admin} et
     * {@code members}), pour que les actions suivantes s'enchaînent comme sur un groupe créé par l'API.
     */
    public void journal(UUID group, UUID admin, UUID... members) {
        List<UUID> targets = Stream.concat(Stream.of(admin), Stream.of(members)).toList();
        Map<String, Object> op = op(admin, group, GroupOpType.CREATE, targets, "Ski");
        GroupOp create = new GroupOp(
                new ConversationId(group),
                1,
                new byte[GroupOp.HASH_BYTES],
                new UserId(admin),
                signer(admin).serial(),
                GroupOpType.CREATE,
                targets.stream().map(UserId::new).sorted(UserId.POSTGRES_ORDER).toList(),
                "Ski",
                Instant.parse((String) op.get("at")));
        jdbc.sql("INSERT INTO group_ops (conversation_id, seq, op_bytes, op_hash, signature, actor_id, op_type,"
                        + " targets) VALUES (?, 1, ?, ?, ?, ?, 'CREATE', ?)")
                .param(group)
                .param(create.encode())
                .param(create.hash())
                .param(Base64Url.decode((String) op.get("signature")))
                .param(admin)
                .param(create.targets().stream().map(UserId::value).toArray(UUID[]::new))
                .update();
    }

    /** L'identifiant du groupe créé par {@code create}. */
    public UUID createdId(TestAccount caller, List<UUID> members) throws Exception {
        return UUID.fromString(
                AuthClient.body(create(caller, "Ski du dimanche", members).andReturn())
                        .get("id")
                        .asString());
    }

    private static String signedName(String name) {
        try {
            return GroupName.parse(name).value();
        } catch (RuntimeException refused) {
            return name;
        }
    }
}
