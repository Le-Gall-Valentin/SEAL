package fr.vlegall.seal.crypto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.support.ProtocolVectors;
import java.time.Instant;
import java.util.HexFormat;
import java.util.OptionalLong;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

@DisplayName("AUTH-40 : TOTP RFC 6238")
class TotpTest {

    private static final ProtocolVectors VECTORS = ProtocolVectors.totpRfc6238();
    private static final byte[] SECRET =
            HexFormat.of().parseHex(VECTORS.value("secret").asString());

    @TestFactory
    @DisplayName("QA-01 : chaque ligne SHA1 de la RFC 6238 (annexe B) est reproduite")
    Stream<DynamicTest> qa01Rfc6238VectorsAreReproduced() {
        return VECTORS.cases("tests")
                .map(test ->
                        DynamicTest.dynamicTest("T = " + test.get("unixSeconds").asLong(), () -> {
                            long step = Totp.stepAt(Instant.ofEpochSecond(
                                    test.get("unixSeconds").asLong()));

                            assertThat(step).isEqualTo(test.get("step").asLong());
                            assertThat(Totp.code(
                                            SECRET, step, test.get("digits").asInt()))
                                    .isEqualTo(test.get("code").asString());
                        }));
    }

    @Test
    @DisplayName("AUTH-40 : le code à 6 chiffres est la fin du code à 8 chiffres de la RFC")
    void auth40SixDigitsAreTheTailOfTheRfcCode() {
        assertThat(Totp.code(SECRET, 1)).isEqualTo("287082");
    }

    @Test
    @DisplayName("AUTH-40 : le pas courant et ses deux voisins sont acceptés, et le pas trouvé est rendu")
    void auth40AdjacentStepsAreAccepted() {
        Instant now = Instant.ofEpochSecond(1_234_567_890L);
        long step = Totp.stepAt(now);

        assertThat(Totp.matchingStep(SECRET, Totp.code(SECRET, step), now)).isEqualTo(OptionalLong.of(step));
        assertThat(Totp.matchingStep(SECRET, Totp.code(SECRET, step - 1), now)).isEqualTo(OptionalLong.of(step - 1));
        assertThat(Totp.matchingStep(SECRET, Totp.code(SECRET, step + 1), now)).isEqualTo(OptionalLong.of(step + 1));
    }

    @Test
    @DisplayName("AUTH-40 : un code de deux pas d'écart, ou mal formé, est refusé")
    void auth40DistantOrMalformedCodesAreRefused() {
        Instant now = Instant.ofEpochSecond(1_234_567_890L);
        long step = Totp.stepAt(now);

        assertThat(Totp.matchingStep(SECRET, Totp.code(SECRET, step - 2), now)).isEmpty();
        assertThat(Totp.matchingStep(SECRET, Totp.code(SECRET, step + 2), now)).isEmpty();
        assertThat(Totp.matchingStep(SECRET, "12345", now)).isEmpty();
        assertThat(Totp.matchingStep(SECRET, "12345a", now)).isEmpty();
        assertThat(Totp.matchingStep(SECRET, "１２３４５６", now)).isEmpty();
        assertThat(Totp.matchingStep(SECRET, null, now)).isEmpty();
    }

    @Test
    @DisplayName("AUTH-40 : un secret neuf fait 160 bits")
    void auth40NewSecretIs160Bits() {
        assertThat(Totp.newSecret()).hasSize(20);
        assertThat(Totp.newSecret()).isNotEqualTo(Totp.newSecret());
    }

    @Test
    @DisplayName("AUTH-40 : un secret d'une autre taille est refusé")
    void auth40SecretOfAnotherSizeIsRefused() {
        assertThatThrownBy(() -> Totp.code(new byte[10], 1)).isInstanceOf(IllegalArgumentException.class);
    }
}
