package fr.vlegall.seal.crypto;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("AUTH-43 : codes de secours")
class RecoveryCodesTest {

    @Test
    @DisplayName("AUTH-43 : 10 codes distincts au format XXXX-XXXX-XXXX-XXXX, en base32")
    void auth43TenCodesInTheFormat() {
        List<String> codes = RecoveryCodes.generate();

        assertThat(codes).hasSize(10).allMatch(code -> code.matches("[A-Z2-7]{4}(-[A-Z2-7]{4}){3}"));
        assertThat(new HashSet<>(codes)).hasSize(10);
    }

    @Test
    @DisplayName("AUTH-43 : le haché est le SHA-256 du code sans tirets, saisi en minuscules ou avec espaces")
    void auth43HashIgnoresCaseDashesAndSpaces() {
        byte[] expected = Digests.sha256("ABCDEFGHIJKLMNOP".getBytes(StandardCharsets.US_ASCII));

        assertThat(RecoveryCodes.hash("ABCD-EFGH-IJKL-MNOP")).contains(expected);
        assertThat(RecoveryCodes.hash(" abcd-efgh ijkl-mnop ")).contains(expected);
        assertThat(RecoveryCodes.hash("ABCDEFGHIJKLMNOP")).contains(expected);
    }

    @Test
    @DisplayName("AUTH-43 : une saisie qui n'a pas la forme d'un code n'est pas hachée")
    void auth43MalformedInputIsNotHashed() {
        assertThat(RecoveryCodes.hash("ABCD-EFGH-IJKL")).isEmpty();
        assertThat(RecoveryCodes.hash("ABCD-EFGH-IJKL-MNO1")).isEmpty();
        assertThat(RecoveryCodes.hash("123456")).isEmpty();
        assertThat(RecoveryCodes.hash(null)).isEmpty();
    }
}
