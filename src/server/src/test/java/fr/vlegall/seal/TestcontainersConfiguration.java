package fr.vlegall.seal;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * PostgreSQL 18 jetable (QA-05), même version que l'image de docker compose. DATA-05, ADR 0057 (décision 4) : comme en
 * production, Flyway migre sous le rôle propriétaire du conteneur et l'application se connecte sous {@code seal_app},
 * dont le callback DATA-05 pose le mot de passe après les migrations ; toute la suite éprouve donc les droits du rôle
 * limité.
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfiguration {

    public static final String POSTGRES_IMAGE = "postgres:18.6-alpine3.24";

    /** Mot de passe de {@code seal_app} pour les tests, posé à chaque démarrage par le callback DATA-05. */
    static final String APP_PASSWORD = "seal-app-test";

    /**
     * Le rôle propriétaire, pour les seuls tests qui jouent un serveur compromis ou une panne (DDL, nouvelle base). Un
     * type à part, et non un second {@link JdbcClient}, qui prendrait la place du client de l'application.
     */
    public record OwnerJdbc(DriverManagerDataSource dataSource) {

        public JdbcClient jdbc() {
            return JdbcClient.create(dataSource);
        }
    }

    @Bean
    PostgreSQLContainer postgres() {
        return new PostgreSQLContainer(POSTGRES_IMAGE).withDatabaseName("seal").withUsername("seal");
    }

    @Bean
    DynamicPropertyRegistrar databaseRoles(PostgreSQLContainer postgres) {
        return registry -> {
            registry.add("spring.datasource.url", postgres::getJdbcUrl);
            registry.add("spring.datasource.username", () -> "seal_app");
            registry.add("spring.datasource.password", () -> APP_PASSWORD);
            registry.add("spring.flyway.user", postgres::getUsername);
            registry.add("spring.flyway.password", postgres::getPassword);
        };
    }

    @Bean
    OwnerJdbc ownerJdbc(PostgreSQLContainer postgres) {
        return new OwnerJdbc(
                new DriverManagerDataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword()));
    }
}
