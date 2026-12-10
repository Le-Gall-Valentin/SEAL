package fr.vlegall.seal.authentication.domain.model;

/** Issue de la définition d'un mot de passe par un compte qui n'en a pas (ACC-04, ADR 0055, décision 12). */
public sealed interface PasswordDefinition {

    /** Mot de passe enregistré, à cette version (ADR 0023). */
    record Defined(long version) implements PasswordDefinition {}

    /** Le compte a déjà un mot de passe : il doit donner {@code currentPassword} (400). */
    record AlreadySet() implements PasswordDefinition {}

    record WeakPassword() implements PasswordDefinition {}

    record CompromisedPassword() implements PasswordDefinition {}
}
