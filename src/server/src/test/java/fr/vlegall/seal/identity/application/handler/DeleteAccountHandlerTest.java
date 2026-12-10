package fr.vlegall.seal.identity.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.Account;
import fr.vlegall.seal.identity.domain.model.AccountDeletion;
import fr.vlegall.seal.identity.domain.model.AccountStatus;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** ACC-07, AUTH-55, SEC-20, ADR 0055 : la suppression du compte, branches de refus d'abord. */
class DeleteAccountHandlerTest {

    private final InMemoryIdentity identity = new InMemoryIdentity();
    private final Set<UserId> groupMembers = new HashSet<>();
    private final List<String> wiped = new ArrayList<>();
    private final DeleteAccountHandler handler = new DeleteAccountHandler(
            identity.sudo(),
            identity.users(),
            identity.emailCodes(),
            groupMembers::contains,
            List.of(user -> wiped.add("clés:" + user.value()), user -> wiped.add("amis:" + user.value())),
            identity.journal(),
            identity.clock);

    private Account active() {
        Account account = identity.add("valentin", "v@exemple.ca", AccountStatus.ACTIVE);
        identity.emailCodes()
                .renew(account.id(), new byte[32], InMemoryIdentity.NOW, InMemoryIdentity.NOW.plusSeconds(600));
        return account;
    }

    private void assertUntouched(Account account) {
        assertThat(identity.accounts.get(account.id()).status()).isEqualTo(AccountStatus.ACTIVE);
        assertThat(wiped).isEmpty();
        assertThat(identity.codes).hasSize(1);
        assertThat(identity.events).isEmpty();
    }

    @Test
    @DisplayName("AUTH-55 : hors du mode sudo, la suppression est refusée et rien n'est effacé")
    void auth55OutsideSudoIsRefused() {
        Account account = active();
        identity.sudoActive = false;

        assertThatThrownBy(() -> handler.terminate(account.id(), "valentin"))
                .isInstanceOfSatisfying(
                        SealException.class, e -> assertThat(e.code()).isEqualTo(ErrorCode.REAUTH_REQUIRED));
        assertUntouched(account);
    }

    @Test
    @DisplayName("ACC-07 : un compte inconnu, ou déjà supprimé par une requête concurrente, est UNAUTHENTICATED")
    void acc07UnknownOrAlreadyDeleted() {
        Account account = active();
        identity.accounts.put(
                account.id(),
                new Account(
                        account.id(),
                        account.username(),
                        account.displayName(),
                        account.email(),
                        AccountStatus.DELETED));

        for (UserId user : List.of(account.id(), new UserId(UUID.randomUUID()))) {
            assertThatThrownBy(() -> handler.terminate(user, "valentin"))
                    .isInstanceOfSatisfying(
                            SealException.class, e -> assertThat(e.code()).isEqualTo(ErrorCode.UNAUTHENTICATED));
        }
        assertThat(wiped).isEmpty();
        assertThat(identity.events).isEmpty();
    }

    @Test
    @DisplayName("ACC-07 : un identifiant ressaisi différent est WrongUsername ; rien n'est effacé")
    void acc07WrongUsername() {
        Account account = active();

        assertThat(handler.terminate(account.id(), "valentim")).isEqualTo(new AccountDeletion.WrongUsername());
        assertUntouched(account);
    }

    @Test
    @DisplayName("ACC-07, GRP-06 : un membre actif d'un groupe doit d'abord le quitter ; rien n'est effacé")
    void acc07ActiveGroupMember() {
        Account account = active();
        groupMembers.add(account.id());

        assertThat(handler.terminate(account.id(), "valentin")).isEqualTo(new AccountDeletion.ActiveGroupMember());
        assertUntouched(account);
    }

    @Test
    @DisplayName(
            "ACC-07, SEC-20 : identifiant ressaisi en majuscules, chaque contexte est effacé, le compte marqué et journalisé")
    void acc07DeletesTheAccount() {
        Account account = active();
        Account other = identity.add("amie", "a@exemple.ca", AccountStatus.ACTIVE);

        assertThat(handler.terminate(account.id(), "VALENTIN")).isEqualTo(new AccountDeletion.Deleted());
        assertThat(wiped)
                .containsExactly(
                        "clés:" + account.id().value(), "amis:" + account.id().value());
        assertThat(identity.codes).isEmpty();
        assertThat(identity.accounts.get(account.id()).status()).isEqualTo(AccountStatus.DELETED);
        assertThat(identity.deletions).containsExactly(java.util.Map.entry(account.id(), InMemoryIdentity.NOW));
        assertThat(identity.accounts.get(other.id()).status()).isEqualTo(AccountStatus.ACTIVE);
        assertThat(identity.events).containsExactly("deleted:" + account.id().value());
    }
}
