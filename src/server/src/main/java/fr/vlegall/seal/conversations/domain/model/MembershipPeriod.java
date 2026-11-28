package fr.vlegall.seal.conversations.domain.model;

import fr.vlegall.seal.common.UserId;
import java.util.Objects;
import java.util.OptionalLong;

/**
 * ADR 0043 (point 7), ADR 0046 (point 4) : une période d'appartenance. Le membre est destinataire des messages de
 * {@code serverSeq} supérieur à {@code joinedSeq}, et au plus égal à {@code leftSeq} s'il est parti.
 */
public record MembershipPeriod(UserId user, long joinedSeq, OptionalLong leftSeq) {

    public MembershipPeriod {
        Objects.requireNonNull(user, "user");
        Objects.requireNonNull(leftSeq, "leftSeq");
    }
}
