package fr.vlegall.seal.identity.infrastructure.web.dto;

import fr.vlegall.seal.identity.domain.model.InvitationPolicy;
import fr.vlegall.seal.identity.domain.model.PrivacySettings;
import jakarta.validation.constraints.NotNull;

/** Corps et réponse de {@code /api/v1/account/privacy} (ACC-06, ADR 0056, décision 3). */
public record PrivacyBody(
        @NotNull InvitationPolicy invitationPolicy,
        @NotNull Boolean readReceipts,
        @NotNull Boolean typingIndicators) {

    public static PrivacyBody of(PrivacySettings p) {
        return new PrivacyBody(p.invitationPolicy(), p.readReceipts(), p.typingIndicators());
    }

    public PrivacySettings toPrivacy() {
        return new PrivacySettings(invitationPolicy, readReceipts, typingIndicators);
    }
}
