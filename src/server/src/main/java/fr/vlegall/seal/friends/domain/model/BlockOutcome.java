package fr.vlegall.seal.friends.domain.model;

/** FRD-12, ADR 0056 (décision 6) : issue d'un blocage. */
public enum BlockOutcome {
    /** Le blocage est posé, ou l'était déjà. */
    BLOCKED,
    /** Bloquer son propre compte : 400 {@code VALIDATION_FAILED}. */
    SELF,
    /** Compte inconnu, en attente ou supprimé : 404 {@code NOT_FOUND}. */
    NOT_FOUND
}
