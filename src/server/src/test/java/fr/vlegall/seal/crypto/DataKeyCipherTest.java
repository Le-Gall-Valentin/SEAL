package fr.vlegall.seal.crypto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("AUTH-41 : chiffrement au repos par SEAL_DATA_KEY")
class DataKeyCipherTest {

    private static final byte[] KEY = new byte[32];
    private static final byte[] AAD = "compte-a".getBytes(StandardCharsets.UTF_8);
    private static final byte[] SECRET = "secret de 20 octets!".getBytes(StandardCharsets.UTF_8);

    static {
        Arrays.fill(KEY, (byte) 7);
    }

    private final DataKeyCipher cipher = new DataKeyCipher(KEY);

    @Test
    @DisplayName("AUTH-41 : ce qui est scellé s'ouvre avec la même AAD")
    void auth41SealedOpensWithTheSameAad() {
        byte[] sealed = cipher.seal(SECRET, AAD);

        assertThat(sealed).hasSize(12 + SECRET.length + 16);
        assertThat(cipher.open(sealed, AAD)).isEqualTo(SECRET);
    }

    @Test
    @DisplayName("AUTH-41 : l'AAD d'un autre compte est refusée")
    void auth41AnotherAccountsAadIsRefused() {
        byte[] sealed = cipher.seal(SECRET, AAD);

        assertThatThrownBy(() -> cipher.open(sealed, "compte-b".getBytes(StandardCharsets.UTF_8)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageNotContaining("secret");
    }

    @Test
    @DisplayName("AUTH-41 : un octet modifié, ou une autre clé, est refusé")
    void auth41TamperingOrAnotherKeyIsRefused() {
        byte[] sealed = cipher.seal(SECRET, AAD);
        byte[] tampered = sealed.clone();
        tampered[tampered.length - 1] ^= 1;
        byte[] otherKey = new byte[32];

        assertThatThrownBy(() -> cipher.open(tampered, AAD)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new DataKeyCipher(otherKey).open(sealed, AAD))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> cipher.open(new byte[10], AAD)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("AUTH-41 : le nonce est tiré à chaque chiffrement, jamais réutilisé")
    void auth41NonceIsNeverReused() {
        byte[] first = cipher.seal(SECRET, AAD);
        byte[] second = cipher.seal(SECRET, AAD);

        assertThat(Arrays.copyOf(first, 12)).isNotEqualTo(Arrays.copyOf(second, 12));
        assertThat(first).isNotEqualTo(second);
    }

    @Test
    @DisplayName("AUTH-41 : une clé autre que 32 octets est refusée, et la clé n'apparaît dans aucun texte")
    void auth41KeyIs32BytesAndNeverPrinted() {
        assertThatThrownBy(() -> new DataKeyCipher(new byte[16])).isInstanceOf(IllegalArgumentException.class);
        assertThat(cipher.toString()).doesNotContain("7");
    }
}
