package fr.vlegall.seal.conversations.infrastructure.web.dto;

import fr.vlegall.seal.conversations.domain.model.MemberSummary;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Membre d'une conversation : profil public et rôle ({@code ADMIN}, {@code MEMBER}), ADR 0039 (point 6). ACC-07, ADR
 * 0055 (décision 9) : {@code deleted} vrai pour un compte supprimé, sans identifiant ni nom affiché.
 */
public record MemberView(
        UUID userId, @Nullable String username, @Nullable String displayName, String role, boolean deleted) {

    public static MemberView of(MemberSummary member) {
        return new MemberView(
                member.profile().user().value(),
                member.profile().username(),
                member.profile().displayName(),
                member.role().name(),
                member.profile().deleted());
    }
}
