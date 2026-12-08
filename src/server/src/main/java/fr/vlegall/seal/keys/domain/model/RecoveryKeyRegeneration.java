package fr.vlegall.seal.keys.domain.model;

/**
 * Issue d'une régénération de la clé de récupération (KEY-35, ADR 0054 décision 2). Le mode sudo fermé lève une
 * exception (403 {@code REAUTH_REQUIRED}).
 */
public sealed interface RecoveryKeyRegeneration {

    /** Coffre remplacé par la version suivante, clé de récupération datée de l'écriture. */
    record Regenerated() implements RecoveryKeyRegeneration {}

    /** Aucun coffre enregistré : il n'y a pas de clé de récupération à régénérer ; 404 {@code KEY_NOT_FOUND}. */
    record NoVault() implements RecoveryKeyRegeneration {}

    /** Coffre dont la version ne suit pas l'enregistrée : 409 {@code VAULT_VERSION_CONFLICT}. */
    record VaultConflict() implements RecoveryKeyRegeneration {}
}
