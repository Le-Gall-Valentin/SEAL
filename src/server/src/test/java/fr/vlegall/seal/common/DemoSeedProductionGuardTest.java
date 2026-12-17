package fr.vlegall.seal.common;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;

class DemoSeedProductionGuardTest {

    @Configuration(proxyBeanMethods = false)
    @EnableConfigurationProperties(DemoSeedProperties.class)
    static class Properties {}

    private final ApplicationContextRunner runner =
            new ApplicationContextRunner().withUserConfiguration(Properties.class, DemoSeedProductionGuard.class);

    @Test
    @DisplayName("OPS-04 : en profil prod, SEAL_SEED_DEMO=true empêche le démarrage")
    void ops04ProductionRefusesTheSeed() {
        runner.withPropertyValues("spring.profiles.active=prod", "seal.seed-demo.enabled=true")
                .run(context -> {
                    assertThat(context).hasFailed();
                    assertThat(context.getStartupFailure()).rootCause().hasMessageContaining("interdit en profil prod");
                });
    }

    @Test
    @DisplayName("OPS-04 : en profil prod sans semis, ou en profil demo avec, le démarrage continue")
    void ops04OtherwiseStarts() {
        runner.withPropertyValues("spring.profiles.active=prod", "seal.seed-demo.enabled=false")
                .run(context -> assertThat(context).hasNotFailed());
        runner.withPropertyValues("spring.profiles.active=demo", "seal.seed-demo.enabled=true")
                .run(context -> assertThat(context).hasNotFailed().doesNotHaveBean(DemoSeedProductionGuard.class));
    }
}
