package fr.vlegall.seal.security.session;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("AUTH-54 : IP tronquée")
class TruncatedIpTest {

    @Test
    @DisplayName("AUTH-54, ADR 0055 : IPv4 réduite à son /24, a.b.c.x")
    void auth54Ipv4() {
        assertThat(TruncatedIp.of("203.0.113.42")).isEqualTo("203.0.113.x");
        assertThat(TruncatedIp.of("127.0.0.1")).isEqualTo("127.0.0.x");
    }

    @Test
    @DisplayName("AUTH-54, ADR 0055 : IPv6 réduite à son /48, suivi de ::x")
    void auth54Ipv6() {
        assertThat(TruncatedIp.of("2001:db8:85a3:8d3:1319:8a2e:370:7348")).isEqualTo("2001:db8:85a3::x");
        assertThat(TruncatedIp.of("2001:db8::1")).isEqualTo("2001:db8:0::x");
        assertThat(TruncatedIp.of("::1")).isEqualTo("0:0:0::x");
    }

    @Test
    @DisplayName("AUTH-54 : une IPv4 mappée en IPv6 est rendue en IPv4")
    void auth54MappedIpv4() {
        assertThat(TruncatedIp.of("::ffff:198.51.100.7")).isEqualTo("198.51.100.x");
    }

    @Test
    @DisplayName("AUTH-54 : une adresse illisible, ou un nom (jamais résolu), ne donne rien")
    void auth54UnreadableAddress() {
        assertThat(TruncatedIp.of("pas-une-ip")).isNull();
        assertThat(TruncatedIp.of(null)).isNull();
        assertThat(TruncatedIp.of("exemple.ca")).isNull();
    }
}
