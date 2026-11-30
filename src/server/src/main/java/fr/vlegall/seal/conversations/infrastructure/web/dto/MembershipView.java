package fr.vlegall.seal.conversations.infrastructure.web.dto;

import fr.vlegall.seal.conversations.domain.model.MembershipPeriod;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * ADR 0043 (point 7), ADR 0046 (point 4) : une période d'appartenance, anciens membres compris. Le membre est
 * destinataire des messages de {@code serverSeq} dans ]joinedSeq, leftSeq], ou au-delà de {@code joinedSeq} s'il est
 * encore là (7.7, étape 8).
 */
public record MembershipView(
        UUID userId, long joinedSeq, @Nullable Long leftSeq) {

    public static MembershipView of(MembershipPeriod period) {
        return new MembershipView(
                period.user().value(),
                period.joinedSeq(),
                period.leftSeq().isPresent() ? period.leftSeq().getAsLong() : null);
    }
}
