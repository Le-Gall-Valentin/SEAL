package fr.vlegall.seal.identity.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.application.port.in.SeedDemoAccountUseCase;
import fr.vlegall.seal.identity.domain.model.Account;
import fr.vlegall.seal.identity.domain.model.AccountStatus;
import fr.vlegall.seal.identity.domain.model.IdentityException;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SeedDemoAccountHandlerTest {

    private static final String PASSWORD = "phoque-banquise-aurore";

    private record Demo(String username, String displayName, String email)
            implements SeedDemoAccountUseCase.DemoAccount {}

    private static final List<Demo> TRIO = List.of(
            new Demo("alice", "Alice Martin", "alice@seal.test"),
            new Demo("bob", "Bob Gagnon", "bob@seal.test"),
            new Demo("carole", "Carole Roy", "carole@seal.test"));

    private final InMemoryIdentity identity = new InMemoryIdentity();
    private final SeedDemoAccountHandler handler = identity.seedDemoAccountHandler();

    @Test
    @DisplayName(
            "OPS-04 : les comptes semés sont actifs et vérifiés, avec leur mot de passe et leur inscription au journal")
    void ops04SeededAccountsAreActive() {
        List<UserId> ids = handler.seed(TRIO, PASSWORD);

        assertThat(ids).hasSize(3);
        Account alice = identity.accounts.get(ids.getFirst());
        assertThat(alice.status()).isEqualTo(AccountStatus.ACTIVE);
        assertThat(alice.username().value()).isEqualTo("alice");
        assertThat(alice.displayName())
                .isEqualTo(fr.vlegall.seal.identity.domain.model.DisplayName.parse("Alice Martin")
                        .orElseThrow());
        assertThat(identity.storedPasswords).containsEntry(ids.getFirst(), "hash:" + PASSWORD);
        assertThat(identity.personalWords)
                .containsExactly(List.of("alice", "alice"), List.of("bob", "bob"), List.of("carole", "carole"));
        assertThat(identity.events)
                .containsExactly(
                        "registered:" + ids.get(0).value() + ":alice@seal.test",
                        "registered:" + ids.get(1).value() + ":bob@seal.test",
                        "registered:" + ids.get(2).value() + ":carole@seal.test");
        assertThat(identity.codes).isEmpty();
        assertThat(identity.mails).isEmpty();
    }

    @Test
    @DisplayName(
            "OPS-04, FRD-12 : un identifiant déjà pris est gardé tel quel, et pas rendu : ses relations restent à lui")
    void ops04ExistingAccountIsKept() {
        for (AccountStatus status : new AccountStatus[] {AccountStatus.ACTIVE, AccountStatus.PENDING_EMAIL}) {
            InMemoryIdentity fresh = new InMemoryIdentity();
            fresh.add("alice", "alice@exemple.ca", status);

            List<UserId> ids = fresh.seedDemoAccountHandler().seed(TRIO, PASSWORD);

            assertThat(ids).hasSize(2);
            assertThat(fresh.accounts).hasSize(3);
            assertThat(fresh.storedPasswords).hasSize(2);
            assertThat(fresh.personalWords).as("aucun Argon2id pour alice").hasSize(2);
        }
    }

    @Test
    @DisplayName(
            "OPS-04, ADR 0058 (décision 7) : une adresse déjà à un compte actif fait passer ce compte, pas le démarrage")
    void ops04TakenAddressSkipsTheAccount() {
        identity.add("mallory", "bob@seal.test", AccountStatus.ACTIVE);

        List<UserId> ids = handler.seed(TRIO, PASSWORD);

        assertThat(ids).hasSize(2);
        assertThat(ids)
                .extracting(id -> identity.accounts.get(id).username().value())
                .containsExactly("alice", "carole");
    }

    @Test
    @DisplayName("OPS-04, AUTH-11 : un mot de passe refusé pour un seul compte n'en crée aucun")
    void ops04PasswordRefusedForOneAccountCreatesNone() {
        identity.acceptsWords = words -> !words.contains("carole");

        assertThatThrownBy(() -> handler.seed(TRIO, PASSWORD)).isInstanceOf(IdentityException.PasswordTooWeak.class);
        assertThat(identity.accounts).isEmpty();
        assertThat(identity.storedPasswords).isEmpty();
        assertThat(identity.events).isEmpty();
    }

    @Test
    @DisplayName("OPS-04 : rien à créer, rien d'écrit")
    void ops04NothingToCreate() {
        assertThat(handler.seed(List.of(), PASSWORD)).isEmpty();
        assertThat(identity.events).isEmpty();
    }

    @Test
    @DisplayName("OPS-04 : la liste rendue suit l'ordre demandé, un mot de passe haché par compte")
    void ops04ReturnsIdsInOrder() {
        List<UserId> ids = handler.seed(TRIO, PASSWORD);

        assertThat(ids)
                .extracting(id -> identity.accounts.get(id).username().value())
                .containsExactly("alice", "bob", "carole");
        assertThat(identity.storedPasswords).containsOnlyKeys(ids).containsValue("hash:" + PASSWORD);
    }
}
