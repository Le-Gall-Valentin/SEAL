package fr.vlegall.seal.authentication.application.handler;

import fr.vlegall.seal.authentication.domain.model.Password;
import fr.vlegall.seal.authentication.domain.model.PasswordPolicy;
import fr.vlegall.seal.authentication.domain.port.out.Blocklist;
import fr.vlegall.seal.authentication.domain.port.out.CompromisedPasswordPort;
import fr.vlegall.seal.authentication.domain.port.out.PasswordHasher;
import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import java.util.List;
import java.util.Optional;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Politique AUTH-11, contrôle des mots de passe compromis (AUTH-12), puis hachage Argon2id : pour l'inscription, la
 * réinitialisation, le changement et la définition d'un mot de passe (ADR 0055, décision 11).
 */
@ApplicationService
public class PasswordPreparation {

    private final Blocklist blocklist;
    private final PasswordHasher hasher;
    private final CompromisedPasswordPort compromised;

    public PasswordPreparation(Blocklist blocklist, PasswordHasher hasher, CompromisedPasswordPort compromised) {
        this.blocklist = blocklist;
        this.hasher = hasher;
        this.compromised = compromised;
    }

    /**
     * {@code NEVER} : un appel dans une transaction échoue au lieu de garder une connexion pendant le hachage (ADR 0019
     * point 3, ADR 0020).
     *
     * @param personalWords identifiant et partie locale du courriel, qui ne comptent pas (ADR 0019)
     * @return le haché, préfixé par son algorithme ; vide si le mot de passe enfreint AUTH-11
     * @throws SealException {@code PASSWORD_COMPROMISED} (422) si le mot de passe a fuité (AUTH-12) ; un mot de passe
     *     refusé par AUTH-11 n'est pas envoyé au service
     */
    @Transactional(propagation = Propagation.NEVER)
    public Optional<String> prepare(String password, List<String> personalWords) {
        Password candidate = Password.fromInput(password);
        if (!PasswordPolicy.accepts(candidate, personalWords, blocklist)) {
            return Optional.empty();
        }
        if (compromised.isCompromised(candidate)) {
            throw new SealException(ErrorCode.PASSWORD_COMPROMISED);
        }
        return Optional.of(hasher.hash(candidate));
    }
}
