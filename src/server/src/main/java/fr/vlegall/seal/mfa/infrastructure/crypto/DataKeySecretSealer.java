package fr.vlegall.seal.mfa.infrastructure.crypto;

import fr.vlegall.seal.common.DataKey;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.crypto.DataKeyCipher;
import fr.vlegall.seal.mfa.domain.port.out.SecretSealer;
import java.nio.ByteBuffer;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * AUTH-41, ADR 0055 : secret TOTP en AES-256-GCM par {@code SEAL_DATA_KEY}, l'identifiant du compte (16 octets) en
 * AAD. Un secret qui ne s'ouvre pas est refusé (échec fermé) et signalé, sans valeur (SEC-21).
 */
@Component
public class DataKeySecretSealer implements SecretSealer {

    private static final Logger LOG = LoggerFactory.getLogger(DataKeySecretSealer.class);

    private final DataKeyCipher cipher;

    public DataKeySecretSealer(DataKey key) {
        this.cipher = new DataKeyCipher(key.value());
    }

    @Override
    public byte[] seal(UserId owner, byte[] secret) {
        return cipher.seal(secret, aad(owner));
    }

    @Override
    public Optional<byte[]> open(UserId owner, byte[] sealed) {
        try {
            return Optional.of(cipher.open(sealed, aad(owner)));
        } catch (IllegalArgumentException e) {
            LOG.warn("Secret TOTP illisible avec SEAL_DATA_KEY, compte {}", owner.value());
            return Optional.empty();
        }
    }

    private static byte[] aad(UserId owner) {
        return ByteBuffer.allocate(16)
                .putLong(owner.value().getMostSignificantBits())
                .putLong(owner.value().getLeastSignificantBits())
                .array();
    }
}
