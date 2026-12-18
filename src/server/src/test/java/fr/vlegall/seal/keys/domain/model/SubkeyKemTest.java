package fr.vlegall.seal.keys.domain.model;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Arrays;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SubkeyKemTest {

    @Test
    @DisplayName("KEY-05, MSG-50 : chaque mécanisme se relit par son nom signé ; un autre nom est refusé")
    void key05EachKemIsReadByItsWireName() {
        for (SubkeyKem kem : SubkeyKem.values()) {
            assertThat(SubkeyKem.of(kem.wireName())).isSameAs(kem);
        }
        assertThat(SubkeyKem.X25519.wireName()).isEqualTo("DHKEM-X25519-HKDF-SHA256");
        assertThat(SubkeyKem.X_WING.wireName()).isEqualTo("X-WING");
        assertThatThrownBy(() -> SubkeyKem.of("x-wing")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> SubkeyKem.of("ML-KEM-768")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("MSG-50 : la validation des requêtes admet exactement les noms et les tailles des mécanismes")
    void msg50RequestBoundsFollowTheKems() {
        Pattern names = Pattern.compile(SubkeyKem.NAME_PATTERN);
        for (SubkeyKem kem : SubkeyKem.values()) {
            assertThat(names.matcher(kem.wireName()).matches()).isTrue();
        }
        assertThat(names.matcher("ML-KEM-768").matches()).isFalse();
        assertThat(SubkeyKem.MIN_PUBLIC_KEY_BYTES)
                .isEqualTo(Arrays.stream(SubkeyKem.values())
                        .mapToInt(SubkeyKem::publicKeyBytes)
                        .min()
                        .orElseThrow());
        assertThat(SubkeyKem.MAX_PUBLIC_KEY_BYTES)
                .isEqualTo(Arrays.stream(SubkeyKem.values())
                        .mapToInt(SubkeyKem::publicKeyBytes)
                        .max()
                        .orElseThrow());
        assertThat(SubkeyKem.X25519.publicKeyBytes()).isEqualTo(32);
        assertThat(SubkeyKem.X_WING.publicKeyBytes()).isEqualTo(1216);
    }
}
