package fr.vlegall.seal.common;

import java.net.URI;
import java.time.Duration;
import java.util.Objects;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * AUTH-12, ADR 0055 (décision 11) : service Pwned Passwords ({@code seal.compromised-passwords}). Seul le contexte
 * {@code authentication} le reçoit.
 *
 * @param url adresse de {@code /range/}, à laquelle s'ajoute le préfixe de 5 caractères du SHA-1
 * @param timeout délai de connexion et de lecture, 3 secondes
 */
@ConfigurationProperties("seal.compromised-passwords")
public record CompromisedPasswordsProperties(URI url, Duration timeout) {

    public CompromisedPasswordsProperties {
        Objects.requireNonNull(url, "seal.compromised-passwords.url");
        Objects.requireNonNull(timeout, "seal.compromised-passwords.timeout");
        if (timeout.isNegative() || timeout.isZero() || timeout.compareTo(Duration.ofSeconds(10)) > 0) {
            throw new IllegalArgumentException("seal.compromised-passwords.timeout doit valoir entre 1 ms et 10 s");
        }
    }
}
