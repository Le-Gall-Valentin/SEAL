package fr.vlegall.seal.identity.application.port.in;

import fr.vlegall.seal.common.UserId;
import java.util.List;

/**
 * OPS-04, ADR 0058 (décision 7) : comptes de démonstration, actifs et vérifiés, créés au démarrage. Réservé au semeur
 * du profil {@code demo} : aucun contrôleur ne l'atteint (ArchitectureTest).
 */
public interface SeedDemoAccountUseCase {

    /** Un compte à semer ; ses valeurs sont fixées par le semeur. */
    interface DemoAccount {
        String username();

        String displayName();

        String email();
    }

    /**
     * Tout ou rien : le mot de passe est vérifié et haché pour chaque compte à créer avant toute écriture, puis les
     * comptes sont écrits ensemble. Un identifiant déjà pris est gardé tel quel, avec ses amitiés et ses blocages
     * (FRD-12) ; une adresse qui appartient déjà à un compte actif fait passer son compte.
     *
     * @param password soumis à AUTH-11 pour chaque compte, jamais journalisé (SEC-21)
     * @return les comptes créés à cet appel, dans l'ordre demandé
     * @throws fr.vlegall.seal.identity.domain.model.IdentityException.PasswordTooWeak si le mot de passe ne suit pas
     *     AUTH-11 pour l'un des comptes : rien n'est créé, et le démarrage échoue
     */
    List<UserId> seed(List<? extends DemoAccount> accounts, String password);
}
