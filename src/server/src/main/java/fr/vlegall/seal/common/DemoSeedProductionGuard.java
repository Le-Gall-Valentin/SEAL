package fr.vlegall.seal.common;

import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

/**
 * OPS-04, ADR 0058 (décision 7) : en profil {@code prod}, {@code SEAL_SEED_DEMO=true} empêche le démarrage. Des
 * comptes au mot de passe partagé n'ont rien à faire en production ; une faute de configuration échoue fermé.
 */
@Configuration(proxyBeanMethods = false)
@Profile("prod")
final class DemoSeedProductionGuard {

    DemoSeedProductionGuard(DemoSeedProperties properties) {
        if (properties.enabled()) {
            throw new IllegalStateException(
                    "OPS-04 : SEAL_SEED_DEMO=true est interdit en profil prod ; les comptes semés sont réservés au "
                            + "profil demo");
        }
    }
}
