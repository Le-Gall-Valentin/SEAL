package fr.vlegall.seal.identity.application.port.in;

import fr.vlegall.seal.common.UserId;
import java.util.Optional;

/**
 * OPS-04, ADR 0058 (décision 7) : un compte de démonstration, actif et vérifié, créé au démarrage. Réservé au semeur
 * du profil {@code demo} : aucun contrôleur ne l'atteint (ArchitectureTest).
 */
public interface SeedDemoAccountUseCase {

    /**
     * Le compte, s'il vient d'être créé ; vide si l'identifiant existait déjà : ce compte est gardé tel quel, avec ses
     * amitiés et ses blocages (FRD-12).
     *
     * @param password soumis à AUTH-11, jamais journalisé (SEC-21)
     * @throws fr.vlegall.seal.identity.domain.model.IdentityException.PasswordTooWeak si le mot de passe ne suit pas
     *     AUTH-11 : le démarrage échoue
     */
    Optional<UserId> seed(String username, String displayName, String email, String password);
}
