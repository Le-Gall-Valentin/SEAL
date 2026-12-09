package fr.vlegall.seal.authentication.application.port.in;

import fr.vlegall.seal.common.UserId;

/**
 * ACC-07, ADR 0055 : efface le mot de passe, les liaisons OAuth et les liens de réinitialisation du compte supprimé,
 * dans la transaction de l'appelant ({@code identity}).
 */
public interface EraseCredentialsUseCase {

    void wipe(UserId user);
}
