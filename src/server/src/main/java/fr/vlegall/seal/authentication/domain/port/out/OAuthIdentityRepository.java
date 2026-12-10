package fr.vlegall.seal.authentication.domain.port.out;

import fr.vlegall.seal.authentication.domain.model.ExternalIdentity;
import fr.vlegall.seal.authentication.domain.model.LinkedIdentity;
import fr.vlegall.seal.authentication.domain.model.OAuthException;
import fr.vlegall.seal.authentication.domain.model.OAuthProvider;
import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.jspecify.annotations.Nullable;

/** AUTH-31 : table {@code oauth_identities}, un compte par couple (fournisseur, identifiant stable). */
public interface OAuthIdentityRepository {

    /** Le compte lié à ce sujet chez ce fournisseur ; jamais une recherche par courriel. */
    Optional<UserId> findUser(OAuthProvider provider, String subject);

    /** AUTH-55, ADR 0034 : vrai si le compte a une identité liée chez ce fournisseur. */
    boolean isLinked(UserId user, OAuthProvider provider);

    /**
     * ADR 0035, point 2 : les fournisseurs auxquels le compte est lié, configurés ou non, dans l'ordre des boutons de la
     * maquette ; lus en une requête.
     */
    List<OAuthProvider> linkedProviders(UserId user);

    /**
     * Lie l'identité au compte, dans la transaction en cours, avec le courriel vu chez le fournisseur.
     *
     * @throws OAuthException.AlreadyLinked si ce sujet est déjà lié, ou si le compte l'est déjà à ce fournisseur
     */
    void link(UserId user, ExternalIdentity identity, Instant linkedAt);

    /** ACC-04 : identités liées au compte, avec leur courriel et leur date. */
    List<LinkedIdentity> linkedIdentities(UserId user);

    /**
     * ACC-04 : fournisseurs liés au compte, verrouillés jusqu'à la fin de la transaction : deux retraits concurrents se
     * suivent, et le second voit le premier.
     */
    List<OAuthProvider> lockLinked(UserId user);

    /** ACC-04 : retire la liaison ; faux s'il n'y en avait pas. */
    boolean unlink(UserId user, OAuthProvider provider);

    /** Dernier courriel vu chez le fournisseur pour cette identité (ACC-04). */
    void rememberEmail(OAuthProvider provider, String subject, @Nullable String email);

    /** ACC-07 : efface toutes les liaisons du compte. */
    void forgetAll(UserId user);
}
