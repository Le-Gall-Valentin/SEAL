package fr.vlegall.seal.identity.domain.model;

import java.util.Objects;

/** ACC-06, ADR 0056 (décision 3) : à qui le compte ouvre ses invitations, accusés de lecture, indicateur de frappe. */
public record PrivacySettings(InvitationPolicy invitationPolicy, boolean readReceipts, boolean typingIndicators) {

    /** Colonnes de {@code user_settings} par défaut, aussi pour un compte sans ligne. */
    public static final PrivacySettings DEFAULTS = new PrivacySettings(InvitationPolicy.EVERYONE, true, true);

    public PrivacySettings {
        Objects.requireNonNull(invitationPolicy, "invitationPolicy");
    }
}
