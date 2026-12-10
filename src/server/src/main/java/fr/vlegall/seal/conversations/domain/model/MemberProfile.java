package fr.vlegall.seal.conversations.domain.model;

import fr.vlegall.seal.common.UserId;
import java.util.Objects;
import org.jspecify.annotations.Nullable;

/**
 * Profil public d'un membre, tel que {@code identity} le livre : ni courriel ni statut (ADR 0039, point 6). ACC-07, ADR
 * 0055 (décision 9) : un compte supprimé n'a plus ni identifiant ni nom affiché rendus, seulement {@code deleted}.
 */
public record MemberProfile(
        UserId user, @Nullable String username, @Nullable String displayName, boolean deleted) {

    public MemberProfile {
        Objects.requireNonNull(user, "user");
        if (!deleted) {
            Objects.requireNonNull(username, "username");
            Objects.requireNonNull(displayName, "displayName");
        }
    }

    /** Membre actif. */
    public MemberProfile(UserId user, String username, String displayName) {
        this(user, username, displayName, false);
    }

    /** ACC-07 : compte supprimé, sans identifiant ni nom. */
    public static MemberProfile deleted(UserId user) {
        return new MemberProfile(user, null, null, true);
    }
}
