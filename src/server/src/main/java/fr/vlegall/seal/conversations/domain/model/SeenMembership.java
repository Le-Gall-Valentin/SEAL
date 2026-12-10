package fr.vlegall.seal.conversations.domain.model;

import java.util.Objects;

/**
 * ADR 0046 (point 7), ADR 0055 (décision 14) : une période d'appartenance telle que le lecteur la voit, et si son compte
 * est supprimé : le client signe alors ses messages « Compte supprimé ».
 */
public record SeenMembership(MembershipPeriod period, boolean deleted) {

    public SeenMembership {
        Objects.requireNonNull(period, "period");
    }
}
