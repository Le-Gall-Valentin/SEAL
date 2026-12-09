package fr.vlegall.seal.authentication.domain.model;

/** Issue de {@code POST /account/identities/{provider}/link} (ACC-04, ADR 0055). */
public sealed interface LinkStart {

    /** La session peut partir lier ce fournisseur. */
    record Ready(OAuthProvider provider) implements LinkStart {}

    /** Fournisseur inconnu ou non configuré : 404 {@code NOT_FOUND}. */
    record UnknownProvider() implements LinkStart {}

    /** Déjà lié au compte : 409 {@code OAUTH_ALREADY_LINKED}. */
    record AlreadyLinked() implements LinkStart {}
}
