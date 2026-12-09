package fr.vlegall.seal.support;

import fr.vlegall.seal.authentication.domain.model.OAuthProvider;
import fr.vlegall.seal.authentication.infrastructure.security.OAuthClientRegistrations;
import fr.vlegall.seal.common.OAuthClientProperties.Client;
import fr.vlegall.seal.common.SealProperties;
import java.util.List;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/** Microsoft seul configuré, vers le {@link FakeOAuthProvider} (AUTH-34) : l'inscription de production, autres points. */
@TestConfiguration(proxyBeanMethods = false)
public class MicrosoftOAuthTestConfiguration {

    public static final Client MICROSOFT = new Client("microsoft-client", "microsoft-secret");

    @Bean(destroyMethod = "close")
    FakeOAuthProvider fakeOAuthProvider() {
        FakeOAuthProvider fake = FakeOAuthProvider.start();
        fake.client(MICROSOFT.clientId(), MICROSOFT.clientSecret());
        return fake;
    }

    @Bean
    @Primary
    OAuthClientRegistrations fakeOAuthClientRegistrations(FakeOAuthProvider fake, SealProperties seal) {
        return new OAuthClientRegistrations(List.of(
                fake.microsoft(OAuthClientRegistrations.registration(OAuthProvider.MICROSOFT, MICROSOFT, seal.origin()))
                        .build()));
    }
}
