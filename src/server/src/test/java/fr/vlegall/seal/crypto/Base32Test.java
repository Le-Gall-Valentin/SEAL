package fr.vlegall.seal.crypto;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class Base32Test {

    @Test
    @DisplayName("AUTH-40 : base32 de la RFC 4648 (section 10), sans remplissage")
    void auth40Rfc4648Base32() {
        assertThat(Base32.encode(bytes(""))).isEmpty();
        assertThat(Base32.encode(bytes("f"))).isEqualTo("MY");
        assertThat(Base32.encode(bytes("fo"))).isEqualTo("MZXQ");
        assertThat(Base32.encode(bytes("foo"))).isEqualTo("MZXW6");
        assertThat(Base32.encode(bytes("foob"))).isEqualTo("MZXW6YQ");
        assertThat(Base32.encode(bytes("fooba"))).isEqualTo("MZXW6YTB");
        assertThat(Base32.encode(bytes("foobar"))).isEqualTo("MZXW6YTBOI");
    }

    @Test
    @DisplayName("AUTH-40 : 20 octets donnent 32 caractères")
    void auth40TwentyBytesGiveThirtyTwoCharacters() {
        assertThat(Base32.encode(new byte[20])).hasSize(32).matches("[A-Z2-7]+");
    }

    private static byte[] bytes(String text) {
        return text.getBytes(StandardCharsets.US_ASCII);
    }
}
