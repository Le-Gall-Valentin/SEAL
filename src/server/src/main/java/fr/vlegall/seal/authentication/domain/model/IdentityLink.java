package fr.vlegall.seal.authentication.domain.model;

/** Issue du retour d'une liaison OAuth (ACC-04, ADR 0055). */
public sealed interface IdentityLink {

    record Linked() implements IdentityLink {}

    /** L'identité appartient à un autre compte, ou le fournisseur est déjà lié : {@code OAUTH_ALREADY_LINKED}. */
    record AlreadyLinked() implements IdentityLink {}

    /** Compte plus actif : {@code REQUEST_REJECTED}. */
    record Rejected() implements IdentityLink {}
}
