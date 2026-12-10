package fr.vlegall.seal.security.session;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

@DisplayName("AUTH-54 : navigateur et système tirés du User-Agent")
class UserAgentSummaryTest {

    static Stream<Arguments> userAgents() {
        return Stream.of(
                Arguments.of(
                        "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", "Firefox", "Linux"),
                Arguments.of(
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)"
                                + " Chrome/131.0.0.0 Safari/537.36",
                        "Chrome",
                        "Windows"),
                Arguments.of(
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)"
                                + " Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
                        "Edge",
                        "Windows"),
                Arguments.of(
                        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)"
                                + " Version/18.1 Safari/605.1.15",
                        "Safari",
                        "macOS"),
                Arguments.of(
                        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)"
                                + " Chrome/131.0.0.0 Safari/537.36",
                        "Chrome",
                        "macOS"),
                Arguments.of(
                        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)"
                                + " Version/18.1 Mobile/15E148 Safari/604.1",
                        "Safari",
                        "iOS"),
                Arguments.of(
                        "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)"
                                + " CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
                        "Chrome",
                        "iOS"),
                Arguments.of(
                        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko)"
                                + " Chrome/131.0.6778.81 Mobile Safari/537.36",
                        "Chrome",
                        "Android"),
                Arguments.of(
                        "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko)"
                                + " SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
                        "Samsung Internet",
                        "Android"),
                Arguments.of(
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)"
                                + " Chrome/131.0.0.0 Safari/537.36 OPR/115.0.0.0",
                        "Opera",
                        "Windows"),
                Arguments.of(
                        "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko)"
                                + " Chrome/131.0.0.0 Safari/537.36",
                        "Chrome",
                        "ChromeOS"),
                Arguments.of("curl/8.5.0", null, null),
                Arguments.of("", null, null));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("userAgents")
    @DisplayName("AUTH-54, ADR 0055 : User-Agent réels, « Windows » sans version")
    void auth54RealUserAgents(String userAgent, String browser, String os) {
        UserAgentSummary summary = UserAgentSummary.of(userAgent);

        assertThat(summary.browser()).isEqualTo(browser);
        assertThat(summary.os()).isEqualTo(os);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("AUTH-54 : un User-Agent absent ne donne rien ; démesuré, il n'est lu qu'en tête")
    void auth54MissingOrHugeUserAgent() {
        assertThat(UserAgentSummary.of(null)).isEqualTo(new UserAgentSummary(null, null));
        assertThat(UserAgentSummary.of("Firefox/1 ".repeat(10_000)).browser()).isEqualTo("Firefox");
    }
}
