package fr.vlegall.seal.crypto;

import static fr.vlegall.seal.support.ProtocolVectors.bytes;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.support.ProtocolVectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

/** KEY-52, ADR 0054 (décision 8) : empreinte de la clé d'identité, comme le générateur Python et le client. */
@DisplayName("KEY-52 : empreinte de la clé d'identité")
class FingerprintsTest {

    private static final ProtocolVectors VECTORS = ProtocolVectors.fingerprint();

    @TestFactory
    @DisplayName("QA-02 : chaque IK des vecteurs donne son encodage et son empreinte")
    Stream<DynamicTest> key52FingerprintMatchesTheVectors() {
        return VECTORS.cases("valid")
                .map(vector -> DynamicTest.dynamicTest(vector.get("name").asString(), () -> {
                    byte[] ikPublic = bytes(vector, "ikPublic");

                    assertThat(Fingerprints.encoded(ikPublic)).isEqualTo(bytes(vector, "encoded"));
                    assertThat(Fingerprints.of(ikPublic))
                            .isEqualTo(vector.get("fingerprint").asString());
                }));
    }

    @TestFactory
    @DisplayName("KEY-52, échec fermé : une IK hors de 32 octets est refusée")
    Stream<DynamicTest> key52InvalidKeysAreRefused() {
        return VECTORS.cases("invalid")
                .map(vector -> DynamicTest.dynamicTest(vector.get("name").asString(), () -> {
                    byte[] ikPublic = bytes(vector, "ikPublic");
                    assertThatThrownBy(() -> Fingerprints.of(ikPublic)).isInstanceOf(IllegalArgumentException.class);
                }));
    }

    @Test
    @DisplayName("KEY-52 : une IK de 33 octets est refusée")
    void key52LongKeyIsRefused() {
        assertThatThrownBy(() -> Fingerprints.of(new byte[33])).isInstanceOf(IllegalArgumentException.class);
    }
}
