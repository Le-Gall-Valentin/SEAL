package fr.vlegall.seal.identity.domain.model;

/** Issue de {@code DELETE /account} (ACC-07, ADR 0055). */
public sealed interface AccountDeletion {

    record Deleted() implements AccountDeletion {}

    /** L'identifiant ressaisi n'est pas celui du compte : 400 {@code VALIDATION_FAILED}. */
    record WrongUsername() implements AccountDeletion {}

    /** Encore membre actif d'un groupe : 409 {@code STALE_GROUP_STATE} ; le client signe d'abord un LEAVE par groupe. */
    record ActiveGroupMember() implements AccountDeletion {}
}
