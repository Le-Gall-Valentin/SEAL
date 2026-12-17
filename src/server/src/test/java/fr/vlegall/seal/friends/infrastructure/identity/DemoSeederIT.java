package fr.vlegall.seal.friends.infrastructure.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.common.DemoSeedProperties;
import fr.vlegall.seal.friends.application.port.in.SeedFriendshipUseCase;
import fr.vlegall.seal.identity.application.port.in.SeedDemoAccountUseCase;
import fr.vlegall.seal.identity.domain.model.IdentityException;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;

/** OPS-04 : comptes de démonstration semés au démarrage (ADR 0058, décision 7). */
@SealIntegrationTest
@ExtendWith(OutputCaptureExtension.class)
class DemoSeederIT {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private SeedDemoAccountUseCase accounts;

    @Autowired
    private SeedFriendshipUseCase friendships;

    @AfterEach
    void reset() {
        mail.reset();
    }

    /** Trois identifiants neufs : la base de test est partagée et le semis n'y est jamais annulé. */
    private static List<DemoSeeder.Seed> seeds() {
        String run = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        return List.of(
                new DemoSeeder.Seed("alice" + run, "Alice Martin"),
                new DemoSeeder.Seed("bob" + run, "Bob Gagnon"),
                new DemoSeeder.Seed("carole" + run, "Carole Roy"));
    }

    private DemoSeeder seeder(String password, List<DemoSeeder.Seed> seeds) {
        return new DemoSeeder(new DemoSeedProperties(true, password), accounts, friendships, seeds);
    }

    private static String password() {
        return "banquise-aurore-" + UUID.randomUUID().toString().substring(0, 8);
    }

    private Cookie login(AuthClient client, String login, String password, int expected) throws Exception {
        return AuthClient.sessionOf(mvc.perform(
                        client.unsafe(post("/api/v1/auth/login"), null, Map.of("login", login, "password", password)))
                .andExpect(status().is(expected))
                .andReturn());
    }

    private List<String> friendsOf(AuthClient client, Cookie session) throws Exception {
        JsonNode body =
                AuthClient.body(mvc.perform(client.from(get("/api/v1/friends")).cookie(session))
                        .andExpect(status().isOk())
                        .andReturn());
        List<String> names = new ArrayList<>();
        body.get("items").forEach(friend -> names.add(friend.get("username").asString()));
        return names;
    }

    @Test
    @DisplayName("OPS-04 : trois comptes actifs, sans courriel envoyé, qui se connectent et sont amis deux à deux")
    void ops04SeedsThreeActiveFriends(CapturedOutput output) throws Exception {
        List<DemoSeeder.Seed> seeds = seeds();
        String password = password();

        seeder(password, seeds).seed();

        assertThat(mail.sent()).isEmpty();
        AuthClient client = new AuthClient(mvc, mail);
        Cookie alice = login(client, seeds.getFirst().username(), password, 204);
        assertThat(friendsOf(client, alice))
                .containsExactlyInAnyOrder(seeds.get(1).username(), seeds.get(2).username());
        Cookie carole = login(new AuthClient(mvc, mail), seeds.get(2).email(), password, 204);
        assertThat(carole).isNotNull();
        assertThat(output.getAll()).doesNotContain(password);
    }

    @Test
    @DisplayName("OPS-04 : un second démarrage ne change rien, même avec un autre mot de passe")
    void ops04SecondRunChangesNothing() throws Exception {
        List<DemoSeeder.Seed> seeds = seeds();
        String first = password();
        seeder(first, seeds).seed();
        String usernames = seeds.stream()
                .map(DemoSeeder.Seed::username)
                .reduce((a, b) -> a + "," + b)
                .orElseThrow();
        long before =
                jdbc.sql("SELECT count(*) FROM friendships").query(Long.class).single();

        seeder(password(), seeds).seed();

        assertThat(jdbc.sql("SELECT count(*) FROM friendships")
                        .query(Long.class)
                        .single())
                .isEqualTo(before);
        assertThat(jdbc.sql("SELECT count(*) FROM users WHERE username = ANY(string_to_array(:names, ','))")
                        .param("names", usernames)
                        .query(Long.class)
                        .single())
                .isEqualTo(3);
        login(new AuthClient(mvc, mail), seeds.getFirst().username(), first, 204);
    }

    @Test
    @DisplayName("OPS-04, FRD-12 : une amitié retirée entre comptes semés n'est pas recréée au démarrage suivant")
    void ops04RemovedFriendshipStaysRemoved() throws Exception {
        List<DemoSeeder.Seed> seeds = seeds();
        String password = password();
        seeder(password, seeds).seed();
        AuthClient client = new AuthClient(mvc, mail);
        Cookie alice = login(client, seeds.getFirst().username(), password, 204);
        String bobId = jdbc.sql("SELECT id::text FROM users WHERE username = :name")
                .param("name", seeds.get(1).username())
                .query(String.class)
                .single();
        mvc.perform(client.unsafe(delete("/api/v1/friends/" + bobId), alice, null))
                .andExpect(status().isNoContent());

        seeder(password, seeds).seed();

        assertThat(friendsOf(client, alice)).containsExactly(seeds.get(2).username());
    }

    @Test
    @DisplayName("OPS-04 : un compte déjà inscrit sous ce nom est gardé tel quel, avec son mot de passe")
    void ops04ExistingAccountIsKept() throws Exception {
        TestAccount existing = TestAccount.fresh(mvc, mail, "demo");
        List<DemoSeeder.Seed> seeds = List.of(new DemoSeeder.Seed(existing.username, "Autre Nom"), seeds().get(1));

        seeder(password(), seeds).seed();

        login(new AuthClient(mvc, mail), existing.username, AuthClient.PASSWORD, 204);
        assertThat(jdbc.sql("SELECT display_name FROM users WHERE id = :id")
                        .param("id", existing.id)
                        .query(String.class)
                        .single())
                .isNotEqualTo("Autre Nom");
    }

    @Test
    @DisplayName("OPS-04, AUTH-11 : un mot de passe refusé pour le troisième compte seulement n'en crée aucun")
    void ops04PasswordRefusedForTheLastAccountCreatesNone() {
        List<DemoSeeder.Seed> seeds = seeds();
        // Accepté pour alice et bob ; pour carole, une fois son identifiant retiré, il reste moins de 15 caractères.
        String password = seeds.get(2).username() + "-banquise";

        assertThatThrownBy(() -> seeder(password, seeds).seed()).isInstanceOf(IdentityException.PasswordTooWeak.class);
        for (DemoSeeder.Seed seed : seeds) {
            assertThat(jdbc.sql("SELECT count(*) FROM users WHERE username = :name")
                            .param("name", seed.username())
                            .query(Long.class)
                            .single())
                    .as(seed.username())
                    .isZero();
        }
    }

    @Test
    @DisplayName("OPS-04, ADR 0058 (décision 7) : une adresse déjà prise fait passer son compte ; les autres sont amis")
    void ops04TakenAddressSkipsOnlyThatAccount(CapturedOutput output) throws Exception {
        List<DemoSeeder.Seed> seeds = seeds();
        AuthClient mallory = new AuthClient(mvc, mail);
        String squatter = TestAccount.name("squat");
        mallory.verify(mallory.register(seeds.getFirst().email(), squatter));
        String password = password();

        seeder(password, seeds).seed();

        assertThat(jdbc.sql("SELECT count(*) FROM users WHERE username = :name")
                        .param("name", seeds.getFirst().username())
                        .query(Long.class)
                        .single())
                .isZero();
        Cookie bob = login(new AuthClient(mvc, mail), seeds.get(1).username(), password, 204);
        assertThat(friendsOf(new AuthClient(mvc, mail), bob))
                .containsExactly(seeds.get(2).username());
        assertThat(output.getAll())
                .contains(seeds.getFirst().username())
                .doesNotContain(seeds.getFirst().email());
    }

    @Test
    @DisplayName("OPS-04, AUTH-11 : un mot de passe trop faible fait échouer le semis, sans rien créer")
    void ops04WeakPasswordFails() {
        List<DemoSeeder.Seed> seeds = seeds();

        assertThatThrownBy(() -> seeder("motdepasse", seeds).seed())
                .isInstanceOf(IdentityException.PasswordTooWeak.class);
        assertThat(jdbc.sql("SELECT count(*) FROM users WHERE username = :name")
                        .param("name", seeds.getFirst().username())
                        .query(Long.class)
                        .single())
                .isZero();
    }
}
