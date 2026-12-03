package fr.vlegall.seal.conversations.domain.model;

import fr.vlegall.seal.common.UserId;
import java.util.Arrays;
import java.util.Collections;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.TreeMap;

/**
 * GRP-12 : l'état d'un groupe déduit de son journal signé (ADR 0051) : chaque membre actif avec le {@code seq} de son
 * arrivée, l'administrateur, le nom, et le {@code seq} et l'{@code opHash} de la dernière opération, que la suivante
 * doit reprendre. L'administrateur est vide quand le dernier membre est parti. Les membres sont rangés dans l'ordre des octets de leur identifiant.
 */
public record GroupState(
        ConversationId conversationId,
        long seq,
        byte[] opHash,
        Map<UserId, Long> arrivals,
        Optional<UserId> admin,
        String name) {

    public GroupState {
        Objects.requireNonNull(conversationId, "conversationId");
        Objects.requireNonNull(name, "name");
        if (Objects.requireNonNull(opHash, "opHash").length != GroupOp.HASH_BYTES) {
            throw new IllegalArgumentException("opHash fait 32 octets");
        }
        opHash = opHash.clone();
        TreeMap<UserId, Long> sorted = new TreeMap<>(UserId.POSTGRES_ORDER);
        sorted.putAll(arrivals);
        arrivals = Collections.unmodifiableMap(sorted);
        if (Objects.requireNonNull(admin, "admin").isPresent() && !arrivals.containsKey(admin.get())) {
            throw new IllegalArgumentException("l'administrateur est un membre actif");
        }
    }

    public boolean isMember(UserId user) {
        return arrivals.containsKey(user);
    }

    @Override
    public byte[] opHash() {
        return opHash.clone();
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof GroupState that
                && conversationId.equals(that.conversationId)
                && seq == that.seq
                && Arrays.equals(opHash, that.opHash)
                && arrivals.equals(that.arrivals)
                && admin.equals(that.admin)
                && name.equals(that.name);
    }

    @Override
    public int hashCode() {
        return Objects.hash(conversationId, seq, Arrays.hashCode(opHash), arrivals, admin, name);
    }

    @Override
    public String toString() {
        return "GroupState[conversationId=" + conversationId.value() + ", seq=" + seq + ", members=" + arrivals.size()
                + "]";
    }
}
