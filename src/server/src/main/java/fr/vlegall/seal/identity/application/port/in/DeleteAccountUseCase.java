package fr.vlegall.seal.identity.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.AccountDeletion;

/** ACC-07, ADR 0055 : supprimer son compte, en mode sudo, en ressaisissant son identifiant. */
public interface DeleteAccountUseCase {

    AccountDeletion terminate(UserId user, String typedUsername);
}
