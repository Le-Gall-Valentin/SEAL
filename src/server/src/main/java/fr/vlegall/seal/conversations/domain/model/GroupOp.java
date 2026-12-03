package fr.vlegall.seal.conversations.domain.model;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.crypto.Canonical;
import fr.vlegall.seal.crypto.CanonicalReader;
import fr.vlegall.seal.crypto.Digests;
import java.text.Normalizer;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;

/**
 * GRP-10 : opération de groupe signée par l'IK de son acteur (CDC 8.2, PROTOCOL.md section 12, ADR 0051).
 *
 * <pre>
 * GroupOp = struct("SEAL-groupop-v1", uuid(conversationId), u64(seq), bytes(prevHash), uuid(actorId),
 *     bytes(actorCertSerial), u8(type), list(uuid, targets), text(name), u64(at))
 * opHash  = SHA-256(GroupOp)
 * </pre>
 *
 * La forme est vérifiée à la construction (ADR 0051, décision 3) : cibles triées par octets et uniques, leur nombre et
 * le nom selon le type, {@code seq} 1 pour CREATE seul, {@code prevHash} de 32 octets, date en millisecondes. Droits et
 * chaînage relèvent de {@link GroupJournal}.
 */
public record GroupOp(
        ConversationId conversationId,
        long seq,
        byte[] prevHash,
        UserId actor,
        byte[] actorCertSerial,
        GroupOpType type,
        List<UserId> targets,
        String name,
        Instant at) {

    public static final String LABEL = "SEAL-groupop-v1";

    /** {@code prevHash} de CREATE : 32 zéros. */
    public static final int HASH_BYTES = 32;

    private static final int SERIAL_BYTES = 16;

    public GroupOp {
        Objects.requireNonNull(conversationId, "conversationId");
        Objects.requireNonNull(actor, "actor");
        Objects.requireNonNull(type, "type");
        Objects.requireNonNull(name, "name");
        if (seq < 1 || (seq == 1) != (type == GroupOpType.CREATE)) {
            throw new IllegalArgumentException("seq vaut 1 pour CREATE seul");
        }
        if (Objects.requireNonNull(prevHash, "prevHash").length != HASH_BYTES) {
            throw new IllegalArgumentException("prevHash fait 32 octets");
        }
        if (Objects.requireNonNull(actorCertSerial, "actorCertSerial").length != SERIAL_BYTES) {
            throw new IllegalArgumentException("un numéro de série fait 16 octets");
        }
        prevHash = prevHash.clone();
        actorCertSerial = actorCertSerial.clone();
        targets = List.copyOf(targets);
        for (int i = 1; i < targets.size(); i++) {
            if (UserId.POSTGRES_ORDER.compare(targets.get(i - 1), targets.get(i)) >= 0) {
                throw new IllegalArgumentException("cibles triées par octets, sans doublon");
            }
        }
        if (!type.admitsTargets(targets.size())) {
            throw new IllegalArgumentException("nombre de cibles hors des bornes du type");
        }
        String normalized = Normalizer.normalize(name, Normalizer.Form.NFC);
        int length = normalized.codePointCount(0, normalized.length());
        if (type.named() ? length < 1 || length > GroupName.MAX_LENGTH : !name.isEmpty()) {
            throw new IllegalArgumentException("nom requis pour CREATE et RENAME seuls, de 1 à 64 caractères");
        }
        if (!Objects.requireNonNull(at, "at").equals(at.truncatedTo(ChronoUnit.MILLIS))) {
            throw new IllegalArgumentException("la date signée est en millisecondes");
        }
    }

    /** GRP-10 : relit une opération stockée ; une forme non canonique lève {@link IllegalArgumentException}. */
    public static GroupOp decode(byte[] encoded) {
        CanonicalReader reader = CanonicalReader.of(encoded, LABEL);
        ConversationId conversation = new ConversationId(reader.uuid());
        long seq = reader.u64();
        byte[] prevHash = reader.bytes();
        UserId actor = new UserId(reader.uuid());
        byte[] serial = reader.bytes();
        GroupOpType type = GroupOpType.fromCode(reader.u8());
        List<UserId> targets =
                reader.list(reader::uuid).stream().map(UserId::new).toList();
        GroupOp op = new GroupOp(
                conversation,
                seq,
                prevHash,
                actor,
                serial,
                type,
                targets,
                reader.text(),
                Instant.ofEpochMilli(reader.u64()));
        reader.end();
        if (!Arrays.equals(op.encode(), encoded)) {
            throw new IllegalArgumentException("opération hors de la forme canonique");
        }
        return op;
    }

    /** Octets signés par l'acteur. */
    public byte[] encode() {
        return Canonical.struct(
                LABEL,
                Canonical.uuid(conversationId.value()),
                Canonical.u64(seq),
                Canonical.bytes(prevHash),
                Canonical.uuid(actor.value()),
                Canonical.bytes(actorCertSerial),
                Canonical.u8(type.code()),
                Canonical.list(target -> Canonical.uuid(target.value()), targets),
                Canonical.text(name),
                Canonical.u64(at.toEpochMilli()));
    }

    /** {@code opHash}, que reprend le {@code prevHash} de l'opération suivante. */
    public byte[] hash() {
        return Digests.sha256(encode());
    }

    /** Le nom normalisé NFC, tel qu'il est signé. */
    public String normalizedName() {
        return Normalizer.normalize(name, Normalizer.Form.NFC);
    }

    @Override
    public byte[] prevHash() {
        return prevHash.clone();
    }

    @Override
    public byte[] actorCertSerial() {
        return actorCertSerial.clone();
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof GroupOp that && Arrays.equals(encode(), that.encode());
    }

    @Override
    public int hashCode() {
        return Arrays.hashCode(encode());
    }

    @Override
    public String toString() {
        return "GroupOp[conversationId=" + conversationId.value() + ", seq=" + seq + ", type=" + type + ", actor="
                + actor.value() + "]";
    }
}
