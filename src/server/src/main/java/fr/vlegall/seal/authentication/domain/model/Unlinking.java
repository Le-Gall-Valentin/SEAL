package fr.vlegall.seal.authentication.domain.model;

/** Issue de {@code DELETE /account/identities/{provider}} (ACC-04, ADR 0055). */
public sealed interface Unlinking {

    record Unlinked() implements Unlinking {}

    /** Fournisseur inconnu ou non lié : 404 {@code NOT_FOUND}. */
    record NotLinked() implements Unlinking {}

    /** Dernière méthode de connexion d'un compte sans mot de passe : 409 {@code LAST_LOGIN_METHOD}. */
    record LastLoginMethod() implements Unlinking {}
}
