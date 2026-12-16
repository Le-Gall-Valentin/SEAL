package fr.vlegall.seal.common.web;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Properties;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;

@DisplayName("API-03 : la spécification OpenAPI n'est exposée qu'en développement")
class OpenApiExposureTest {

    private static Properties yaml(String resource) {
        YamlPropertiesFactoryBean factory = new YamlPropertiesFactoryBean();
        factory.setResources(new ClassPathResource(resource));
        Properties properties = factory.getObject();
        assertThat(properties).as(resource).isNotNull();
        return properties;
    }

    @Test
    @DisplayName("API-03, ADR 0057 (décision 5) : désactivée par défaut, et aucun profil de déploiement ne l'active")
    void api03DisabledOutsideDevelopment() {
        assertThat(yaml("application.yaml").getProperty("springdoc.api-docs.enabled"))
                .isEqualTo("false");
        for (String profile : new String[] {"application-prod.yaml", "application-tls.yaml"}) {
            assertThat(yaml(profile).getProperty("springdoc.api-docs.enabled"))
                    .as(profile)
                    .isNotEqualTo("true");
        }
    }
}
