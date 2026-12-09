package fr.vlegall.seal.authentication.domain.port.out;

import fr.vlegall.seal.authentication.domain.model.StoredCredential;
import fr.vlegall.seal.common.UserId;
import java.util.Optional;
import java.util.OptionalLong;

/** Table {@code user_credentials} : un compte uniquement OAuth n'y a pas de ligne (ADR 0009). */
public interface CredentialRepository {

    void save(UserId user, String passwordHash);

    /**
     * AUTH-20 : haché du mot de passe du compte et sa version, lus dans la même requête (ADR 0023) ; vide pour un compte
     * sans mot de passe (OAuth, lot 2).
     */
    Optional<StoredCredential> find(UserId user);

    /** ADR 0035, point 2 : vrai si le compte a un mot de passe, sans lire son haché. */
    boolean hasPassword(UserId user);

    /**
     * AUTH-70 : remplace le haché d'un compte qui a déjà un mot de passe et incrémente sa version (ADR 0023), dans la
     * transaction de l'appelant.
     *
     * @return faux si le compte n'a pas de mot de passe : rien n'est écrit (ADR 0022, point 3)
     */
    boolean changeHash(UserId user, String passwordHash);

    /**
     * ACC-01, ADR 0034 : remplace le haché s'il vaut encore {@code expectedHash}, dans la transaction de l'appelant. La
     * version n'augmente que si {@code newVersion} (option « déconnecter mes autres sessions », point 1). Un changement
     * ou une réinitialisation passés entre-temps l'emportent.
     *
     * @return la version désormais en base ; vide si le haché a changé entre-temps ou si le compte n'a pas de mot de
     *     passe : rien n'est écrit
     */
    OptionalLong changeHashIfUnchanged(UserId user, String expectedHash, String newHash, boolean newVersion);

    /**
     * AUTH-70 : verrouille la ligne du compte jusqu'à la fin de la transaction de l'appelant. L'émission d'un lien et la
     * réinitialisation le prennent en premier : elles se sérialisent par compte, sans interblocage (ADR 0022, point 4).
     *
     * @return faux si le compte n'a pas de mot de passe : rien n'est verrouillé
     */
    boolean lock(UserId user);

    /** ACC-04, ADR 0055 : enregistre un premier mot de passe ; sa version, ou vide si le compte en a déjà un. */
    OptionalLong defineIfAbsent(UserId user, String passwordHash);

    /** ACC-07 : efface le mot de passe du compte. */
    void forget(UserId user);
}
