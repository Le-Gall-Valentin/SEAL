package fr.vlegall.seal.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Base64;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;

/** AUTH-41, SEC-21, ADR 0055 : clé serveur du chiffrement au repos, lue dans SEAL_DATA_KEY. */
@DisplayName("AUTH-41 : clé serveur SEAL_DATA_KEY")
class DataKeyTest {

    private static final byte[] BYTES = new byte[32];

    static {
        for (int i = 0; i < BYTES.length; i++) {
            BYTES[i] = (byte) (100 + i);
        }
    }

    private static final String ENCODED = Base64.getEncoder().encodeToString(BYTES);

    @Configuration(proxyBeanMethods = false)
    @EnableConfigurationProperties(DataKey.class)
    static class Binding {}

    private final ApplicationContextRunner context =
            new ApplicationContextRunner().withUserConfiguration(Binding.class);

    @Test
    @DisplayName("AUTH-41 : 32 octets en base64 donnent la clé, rendue en copie")
    void auth41ThirtyTwoBytesMakeTheKey() {
        DataKey key = new DataKey(ENCODED);

        assertThat(key.value()).isEqualTo(BYTES);
        key.value()[0] = 1;
        assertThat(key.value()).isEqualTo(BYTES);
    }

    @Test
    @DisplayName("AUTH-41, SEC-21 : une clé absente, illisible ou d'une autre taille est refusée, sans être répétée")
    void auth41MissingOrMalformedKeyIsRefused() {
        String notBase64 = "pas-du-base64-secret!";
        String sixteenBytes = Base64.getEncoder().encodeToString(new byte[16]);

        assertThatThrownBy(() -> new DataKey(null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("SEAL_DATA_KEY est vide");
        assertThatThrownBy(() -> new DataKey(" "))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("SEAL_DATA_KEY est vide");
        assertThatThrownBy(() -> new DataKey(notBase64))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageNotContaining(notBase64)
                .hasNoCause();
        assertThatThrownBy(() -> new DataKey(sixteenBytes))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("32 octets")
                .hasMessageNotContaining(sixteenBytes);
    }

    @Test
    @DisplayName("SEC-21 : la clé n'apparaît jamais dans toString")
    void sec21KeyNeverShows() {
        assertThat(new DataKey(ENCODED).toString()).doesNotContain(ENCODED).contains("***");
    }

    @Test
    @DisplayName("AUTH-41, ADR 0055 : sans seal.data-protection.key, le démarrage échoue ; avec, la clé est liée")
    void auth41StartupNeedsTheKey() {
        context.run(started -> assertThat(started).hasFailed());
        context.withPropertyValues("seal.data-protection.key=" + ENCODED)
                .run(started ->
                        assertThat(started.getBean(DataKey.class).value()).isEqualTo(BYTES));
    }
}
