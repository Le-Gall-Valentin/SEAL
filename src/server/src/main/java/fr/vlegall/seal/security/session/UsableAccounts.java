package fr.vlegall.seal.security.session;

import fr.vlegall.seal.common.UserId;

/**
 * ACC-07, ADR 0055 (décision 14) : le compte peut-il encore avoir une session ? Fourni par le contexte {@code identity} :
 * {@code security} n'en dépend pas (ADR 0008, règle 8).
 */
@FunctionalInterface
public interface UsableAccounts {

    /** Faux pour un compte supprimé ou inconnu. */
    boolean usable(UserId user);
}
