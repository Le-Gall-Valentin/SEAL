package fr.vlegall.seal.identity.application.port.in;

import fr.vlegall.seal.common.UserId;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Annuaire interne demandé par le contexte {@code friends} (FRD-02, ADR 0037, point 8) : il ne trouve que les comptes
 * actifs, par leur identifiant exact, et ne livre ni courriel ni statut. Aucune recherche ni liste d'utilisateurs n'en
 * sort vers l'API (API-01). Appelé depuis un autre contexte : la signature ne porte que des types de la JDK,
 * {@link UserId} et l'interface {@link Profile}, rangée ici même ; son implémentation reste dans {@code identity}.
 */
public interface UserDirectoryQuery {

    /** Profil public d'un compte actif. */
    interface Profile {
        UserId user();

        /** Identifiant, sans {@code @}. */
        String username();

        String displayName();
    }

    /**
     * Profil du compte actif qui porte exactement cet identifiant (AUTH-01, déjà normalisé par l'appelant) ; vide pour un
     * compte en attente, supprimé ou inconnu, et pour un identifiant mal formé, sans erreur.
     */
    Optional<Profile> findActiveByUsername(String username);

    /** FRD-10 : profils des comptes encore actifs parmi ceux demandés, dans l'ordre de la demande, sans doublon. */
    List<Profile> activeProfiles(Collection<UserId> users);

    /**
     * ACC-07 : verrou partagé sur un compte actif, tenu jusqu'à la fin de la transaction de l'appelant, qui doit en avoir
     * une : une suppression concurrente du compte passe avant ou après, jamais pendant. Faux s'il n'est plus actif.
     */
    boolean lockActive(UserId user);

    /** FRD-03 : faux si le compte a fermé ses invitations (politique {@code NOBODY}, ACC-06). */
    boolean acceptsInvitations(UserId user);

    /** NR-04, ACC-06 : faux si le compte a désactivé ses accusés de lecture (ADR 0049, décision 12). */
    boolean sendsReadReceipts(UserId user);

    /** CNV-09, ACC-06 : faux si le compte a coupé son indicateur de frappe (ADR 0056, décision 7). */
    boolean sendsTypingIndicators(UserId user);

    /** ACC-07, ADR 0055 (décision 9) : les comptes supprimés parmi ceux demandés, pour marquer les vues. */
    Set<UserId> closedAmong(Collection<UserId> users);
}
