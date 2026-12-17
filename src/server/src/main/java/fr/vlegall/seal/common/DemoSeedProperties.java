package fr.vlegall.seal.common;

import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * OPS-04, ADR 0058 (décision 7) : comptes de démonstration semés au démarrage, sous {@code seal.seed-demo}. Le mot de
 * passe vient de {@code SEAL_SEED_DEMO_PASSWORD}, tiré par {@code gen-certs} ; il n'apparaît dans aucun message ni
 * {@code toString} (SEC-21).
 *
 * @param enabled {@code SEAL_SEED_DEMO} : le semis n'agit qu'en profil {@code demo}, et empêche le démarrage en
 *     profil {@code prod}
 * @param password mot de passe des trois comptes, soumis à AUTH-11
 */
@ConfigurationProperties("seal.seed-demo")
public record DemoSeedProperties(boolean enabled, @Nullable String password) {

    @Override
    public String toString() {
        return "DemoSeedProperties[enabled=" + enabled + ", password=***]";
    }
}
