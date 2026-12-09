package fr.vlegall.seal.authentication.application.port.in;

import fr.vlegall.seal.authentication.domain.model.Unlinking;
import fr.vlegall.seal.common.UserId;

/** ACC-04, ADR 0055 : délier un fournisseur, en mode sudo, sans retirer la dernière méthode de connexion. */
public interface UnlinkIdentityUseCase {

    Unlinking unlink(UserId user, String registrationId);
}
