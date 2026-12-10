package fr.vlegall.seal.authentication.infrastructure.security;

import fr.vlegall.seal.authentication.domain.model.Password;
import fr.vlegall.seal.authentication.domain.port.out.CompromisedPasswordPort;
import fr.vlegall.seal.common.CompromisedPasswordsProperties;
import java.io.IOException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.client.ClientHttpResponse;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.web.authentication.password.HaveIBeenPwnedRestApiPasswordChecker;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * AUTH-12, ADR 0055 (décision 11) : {@link HaveIBeenPwnedRestApiPasswordChecker} de Spring Security, qui n'envoie que
 * les 5 premiers caractères du SHA-1. Il avale ses pannes et répond « non compromis » : un intercepteur les relève, pour
 * les écrire en WARN (journal applicatif, hors de {@code security_events}) sans arrêter l'action. Délai de 3 secondes.
 */
@Component
public class PwnedPasswordsAdapter implements CompromisedPasswordPort {

    private static final Logger LOG = LoggerFactory.getLogger(PwnedPasswordsAdapter.class);

    /** Panne relevée pendant la vérification en cours, sur ce fil. */
    private final ThreadLocal<Boolean> failed = new ThreadLocal<>();

    private final HaveIBeenPwnedRestApiPasswordChecker checker = new HaveIBeenPwnedRestApiPasswordChecker();

    public PwnedPasswordsAdapter(CompromisedPasswordsProperties properties) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(properties.timeout());
        factory.setReadTimeout(properties.timeout());
        checker.setRestClient(RestClient.builder()
                .baseUrl(properties.url().toString())
                .requestFactory(factory)
                .requestInterceptor((request, body, execution) -> {
                    try {
                        ClientHttpResponse response = execution.execute(request, body);
                        if (response.getStatusCode().isError()) {
                            failed.set(true);
                        }
                        return response;
                    } catch (IOException e) {
                        failed.set(true);
                        throw e;
                    }
                })
                .build());
    }

    @Override
    public boolean isCompromised(Password password) {
        failed.remove();
        try {
            boolean leaked = checker.check(password.value()).isCompromised();
            if (Boolean.TRUE.equals(failed.get())) {
                // SEC-21 : ni le mot de passe ni son empreinte.
                LOG.warn(
                        "Pwned Passwords injoignable ou en erreur : contrôle des mots de passe compromis sauté (AUTH-12)");
                return false;
            }
            return leaked;
        } finally {
            failed.remove();
        }
    }
}
