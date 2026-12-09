package fr.vlegall.seal.authentication.application.port.in;

import fr.vlegall.seal.authentication.domain.model.PasswordDefinition;
import fr.vlegall.seal.common.UserId;

/** ACC-04, ADR 0055 (décision 12) : un compte sans mot de passe en définit un, en mode sudo. */
public interface DefinePasswordUseCase {

    PasswordDefinition define(UserId user, String newPassword);
}
