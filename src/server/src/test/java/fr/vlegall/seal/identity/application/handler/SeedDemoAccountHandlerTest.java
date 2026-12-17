package fr.vlegall.seal.identity.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.Account;
import fr.vlegall.seal.identity.domain.model.AccountStatus;
import fr.vlegall.seal.identity.domain.model.IdentityException;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SeedDemoAccountHandlerTest {

    private final InMemoryIdentity identity = new InMemoryIdentity();
    private final SeedDemoAccountHandler handler = identity.seedDemoAccountHandler();

    @Test
    @DisplayName("OPS-04 : le compte semé est actif et vérifié, avec son mot de passe et son inscription au journal")
    void ops04SeededAccountIsActive() {
        UserId id = handler.seed("alice", "Alice Martin", "alice@seal.test", "phoque-banquise-aurore")
                .orElseThrow();

        Account account = identity.accounts.get(id);
        assertThat(account.status()).isEqualTo(AccountStatus.ACTIVE);
        assertThat(account.username().value()).isEqualTo("alice");
        assertThat(account.displayName())
                .isEqualTo(fr.vlegall.seal.identity.domain.model.DisplayName.parse("Alice Martin")
                        .orElseThrow());
        assertThat(identity.storedPasswords).containsExactly(Map.entry(id, "hash:phoque-banquise-aurore"));
        assertThat(identity.personalWords).containsExactly(List.of("alice", "alice"));
        assertThat(identity.events).containsExactly("registered:" + id.value() + ":alice@seal.test");
        assertThat(identity.codes).isEmpty();
        assertThat(identity.mails).isEmpty();
    }

    @Test
    @DisplayName(
            "OPS-04, FRD-12 : un compte déjà présent est gardé tel quel, et pas rendu : ses relations restent à lui")
    void ops04ExistingAccountIsKept() {
        for (AccountStatus status : new AccountStatus[] {AccountStatus.ACTIVE, AccountStatus.PENDING_EMAIL}) {
            InMemoryIdentity fresh = new InMemoryIdentity();
            fresh.add("alice", "alice@exemple.ca", status);

            assertThat(fresh.seedDemoAccountHandler()
                            .seed("alice", "Alice Martin", "alice@seal.test", "phoque-banquise-aurore"))
                    .isEmpty();
            assertThat(fresh.accounts).hasSize(1);
            assertThat(fresh.storedPasswords).isEmpty();
            assertThat(fresh.personalWords).as("aucun Argon2id pour rien").isEmpty();
        }
    }

    @Test
    @DisplayName("OPS-04, AUTH-11 : un mot de passe trop faible fait échouer le semis, sans rien créer")
    void ops04WeakPasswordFails() {
        identity.passwordAccepted = false;

        assertThatThrownBy(() -> handler.seed("alice", "Alice Martin", "alice@seal.test", "phoque-banquise-aurore"))
                .isInstanceOf(IdentityException.PasswordTooWeak.class);
        assertThat(identity.accounts).isEmpty();
    }
}
