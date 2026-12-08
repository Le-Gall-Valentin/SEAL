package fr.vlegall.seal.keys.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.domain.model.SavedVault;
import java.util.Optional;

/**
 * KEY-33 : coffre de clés du compte, relu par un nouvel appareil, avec la date de sa clé de récupération (KEY-35) ; vide
 * s'il n'en a pas encore.
 */
public interface VaultQuery {

    Optional<SavedVault> read(UserId user);
}
