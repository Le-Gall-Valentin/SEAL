package fr.vlegall.seal.friends.infrastructure.identity;

import fr.vlegall.seal.common.DemoSeedProperties;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.application.port.in.SeedFriendshipUseCase;
import fr.vlegall.seal.identity.application.port.in.SeedDemoAccountUseCase;
import java.util.List;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/**
 * OPS-04, ADR 0058 (décision 7) : au démarrage du profil {@code demo}, avec {@code SEAL_SEED_DEMO=true}, Alice, Bob et
 * Carole, actifs et amis entre eux. Leurs clés naissent à leur première connexion (KEY-02) : le serveur n'en crée
 * aucune. Idempotent : seuls les comptes créés à ce démarrage deviennent amis entre eux ; un compte déjà présent garde
 * ses relations, et une amitié retirée ou un blocage posé pendant la démonstration survit au redémarrage (FRD-12). Rangé dans {@code friends}, qui
 * appelle {@code identity} par son port d'entrée (ADR 0008, règle 9) : {@code common} ne connaît aucun contexte.
 */
@Component
@Profile("demo")
class DemoSeeder implements ApplicationRunner {

    private static final Logger LOG = LoggerFactory.getLogger(DemoSeeder.class);

    /** ADR 0058 : les noms de la démonstration, à des adresses du domaine réservé {@code seal.test} (RFC 2606). */
    record Seed(String username, String displayName) {
        String email() {
            return username + "@seal.test";
        }
    }

    static final List<Seed> SEEDS =
            List.of(new Seed("alice", "Alice Martin"), new Seed("bob", "Bob Gagnon"), new Seed("carole", "Carole Roy"));

    private final DemoSeedProperties properties;
    private final SeedDemoAccountUseCase accounts;
    private final SeedFriendshipUseCase friendships;
    private final List<Seed> seeds;

    @Autowired
    DemoSeeder(DemoSeedProperties properties, SeedDemoAccountUseCase accounts, SeedFriendshipUseCase friendships) {
        this(properties, accounts, friendships, SEEDS);
    }

    /** Les tests sèment d'autres identifiants : la base de test est partagée, et ce semis n'y est jamais annulé. */
    DemoSeeder(
            DemoSeedProperties properties,
            SeedDemoAccountUseCase accounts,
            SeedFriendshipUseCase friendships,
            List<Seed> seeds) {
        this.properties = properties;
        this.accounts = accounts;
        this.friendships = friendships;
        this.seeds = List.copyOf(seeds);
    }

    @Override
    public void run(ApplicationArguments args) {
        seed();
    }

    /** Sans {@code SEAL_SEED_DEMO=true}, rien ; sans mot de passe, ou trop faible (AUTH-11), le démarrage échoue. */
    void seed() {
        if (!properties.enabled()) {
            return;
        }
        String password = properties.password();
        if (password == null || !StringUtils.hasText(password)) {
            throw new IllegalStateException(
                    "OPS-04 : SEAL_SEED_DEMO=true exige SEAL_SEED_DEMO_PASSWORD ; lancez scripts/gen-certs.sh");
        }
        List<UserId> seeded = seeds.stream()
                .map(seed -> accounts.seed(seed.username(), seed.displayName(), seed.email(), password))
                .flatMap(Optional::stream)
                .toList();
        for (int i = 0; i < seeded.size(); i++) {
            for (int j = i + 1; j < seeded.size(); j++) {
                friendships.befriend(seeded.get(i), seeded.get(j));
            }
        }
        LOG.info("OPS-04 : {} compte(s) de démonstration créé(s), amis entre eux", seeded.size());
    }
}
