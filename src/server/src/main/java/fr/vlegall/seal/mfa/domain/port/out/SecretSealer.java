package fr.vlegall.seal.mfa.domain.port.out;

import fr.vlegall.seal.common.UserId;
import java.util.Optional;

/** AUTH-41 : chiffrement du secret TOTP par la clé serveur, lié au compte qui le possède. */
public interface SecretSealer {

    byte[] seal(UserId owner, byte[] secret);

    /** Le secret, ou vide s'il ne s'ouvre pas : modifié, recopié d'un autre compte ou scellé par une autre clé. */
    Optional<byte[]> open(UserId owner, byte[] sealed);
}
