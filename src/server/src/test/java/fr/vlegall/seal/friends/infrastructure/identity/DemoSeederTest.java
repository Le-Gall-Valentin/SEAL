package fr.vlegall.seal.friends.infrastructure.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.DemoSeedProperties;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.application.port.in.SeedFriendshipUseCase;
import fr.vlegall.seal.identity.application.port.in.SeedDemoAccountUseCase;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.AnnotationUtils;

class DemoSeederTest {

    private static final String PASSWORD = "phoque-banquise-aurore";

    private final Map<String, UserId> ids = new HashMap<>();
    private final List<String> seeded = new ArrayList<>();
    private final List<String> befriended = new ArrayList<>();

    private final SeedDemoAccountUseCase accounts = (demo, password) -> {
        demo.forEach(account ->
                seeded.add(account.username() + "/" + account.displayName() + "/" + account.email() + "/" + password));
        return demo.stream()
                .map(account -> ids.get(account.username()))
                .filter(java.util.Objects::nonNull)
                .toList();
    };
    private final SeedFriendshipUseCase friendships = (a, b) -> befriended.add(a + "+" + b);

    private DemoSeeder seeder(boolean enabled, String password) {
        return new DemoSeeder(new DemoSeedProperties(enabled, password), accounts, friendships);
    }

    private UserId id(String username) {
        UserId id = new UserId(UUID.randomUUID());
        ids.put(username, id);
        return id;
    }

    @Test
    @DisplayName("OPS-04 : Alice, Bob et Carole, aux adresses @seal.test, amis deux à deux")
    void ops04SeedsThreeFriends() {
        UserId alice = id("alice");
        UserId bob = id("bob");
        UserId carole = id("carole");

        seeder(true, PASSWORD).seed();

        assertThat(seeded)
                .containsExactly(
                        "alice/Alice Martin/alice@seal.test/" + PASSWORD,
                        "bob/Bob Gagnon/bob@seal.test/" + PASSWORD,
                        "carole/Carole Roy/carole@seal.test/" + PASSWORD);
        assertThat(befriended).containsExactly(alice + "+" + bob, alice + "+" + carole, bob + "+" + carole);
    }

    @Test
    @DisplayName("OPS-04, FRD-12 : un compte déjà présent n'entre dans aucune amitié semée")
    void ops04SkipsAnExistingAccount() {
        UserId alice = id("alice");
        UserId carole = id("carole");

        seeder(true, PASSWORD).seed();

        assertThat(befriended).containsExactly(alice + "+" + carole);
    }

    @Test
    @DisplayName("OPS-04 : sans SEAL_SEED_DEMO=true, rien n'est semé")
    void ops04DisabledSeedsNothing() {
        seeder(false, PASSWORD).seed();

        assertThat(seeded).isEmpty();
        assertThat(befriended).isEmpty();
    }

    @Test
    @DisplayName("OPS-04 : SEAL_SEED_DEMO=true sans mot de passe fait échouer le démarrage")
    void ops04MissingPasswordFails() {
        for (String password : new String[] {null, "", "   "}) {
            assertThatThrownBy(() -> seeder(true, password).seed())
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining("SEAL_SEED_DEMO_PASSWORD");
        }
        assertThat(seeded).isEmpty();
    }

    @Test
    @DisplayName("OPS-04 : le semeur n'existe qu'en profil demo")
    void ops04OnlyInTheDemoProfile() {
        Profile profile = AnnotationUtils.findAnnotation(DemoSeeder.class, Profile.class);

        assertThat(profile).isNotNull();
        assertThat(profile.value()).containsExactly("demo");
    }

    @Test
    @DisplayName("OPS-04, SEC-21 : les réglages ne montrent jamais le mot de passe")
    void ops04PropertiesHideThePassword() {
        assertThat(new DemoSeedProperties(true, PASSWORD).toString()).doesNotContain(PASSWORD);
    }
}
