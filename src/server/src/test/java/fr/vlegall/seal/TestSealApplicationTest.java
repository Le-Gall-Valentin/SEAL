package fr.vlegall.seal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assumptions.assumeThat;

import java.util.Base64;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * AUTH-13, AUTH-41, ADR 0026 (point 8), ADR 0055 : le lanceur de développement tire un poivre et une clé serveur
 * jetables si aucun n'est donné.
 */
@DisplayName("AUTH-13, AUTH-41 : secrets du mode développement")
class TestSealApplicationTest {

    @Test
    @DisplayName("AUTH-13, ADR 0026 (point 8) : le secret jetable fait 32 octets et change à chaque lancement")
    void auth13RandomSecretIsFreshAndThirtyTwoBytes() {
        String first = TestSealApplication.randomSecret(32);
        String second = TestSealApplication.randomSecret(32);

        assertThat(Base64.getDecoder().decode(first)).hasSize(32);
        assertThat(first).isNotEqualTo(second);
    }

    @Test
    @DisplayName("AUTH-13, ADR 0026 (point 8) : un poivre donné en propriété système ou en argument n'est pas remplacé")
    void auth13GivenPepperIsKept() {
        expectGivenIsKept(TestSealApplication.PEPPER_VARIABLE, TestSealApplication.PEPPER_PROPERTY);
    }

    @Test
    @DisplayName("AUTH-41, ADR 0055 : une clé serveur donnée en propriété système ou en argument n'est pas remplacée")
    void auth41GivenDataKeyIsKept() {
        expectGivenIsKept(TestSealApplication.DATA_KEY_VARIABLE, TestSealApplication.DATA_KEY_PROPERTY);
    }

    private static void expectGivenIsKept(String variable, String property) {
        assumeThat(System.getenv(variable)).isNull();
        assertThat(TestSealApplication.given(variable, property, new String[0])).isFalse();
        assertThat(TestSealApplication.given(variable, property, new String[] {"--" + property + "=donne"}))
                .isTrue();
        System.setProperty(variable, "donne");
        try {
            assertThat(TestSealApplication.given(variable, property, new String[0]))
                    .isTrue();
        } finally {
            System.clearProperty(variable);
        }
    }
}
