package fr.vlegall.seal.authentication.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.authentication.domain.model.AccountContact;
import fr.vlegall.seal.authentication.domain.model.PasswordDefinition;
import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** ACC-04, AUTH-11, AUTH-12, ADR 0055 (décision 12) : un compte arrivé par OAuth définit son mot de passe. */
class DefinePasswordHandlerTest {

    private static final String NEW_PASSWORD = "raquette-sous-la-neige";

    private final PasswordFixture fixture = new PasswordFixture();
    private boolean sudoOpen = true;
    private final DefinePasswordHandler handler = new DefinePasswordHandler(
            () -> {
                if (!sudoOpen) {
                    throw new SealException(ErrorCode.REAUTH_REQUIRED);
                }
            },
            fixture.accounts,
            fixture.credentials,
            fixture.preparation(),
            new PasswordChangeWriter(
                    fixture.credentials, fixture.tokens, fixture.changeJournal, fixture.changeMail, fixture.clock));

    @Test
    @DisplayName("AUTH-55 : hors du mode sudo, la définition est refusée avant tout hachage")
    void auth55OutsideSudoIsRefused() {
        AccountContact contact = fixture.active("valentin", false);
        sudoOpen = false;

        assertThatThrownBy(() -> handler.define(contact.user(), NEW_PASSWORD))
                .isInstanceOfSatisfying(
                        SealException.class, e -> assertThat(e.code()).isEqualTo(ErrorCode.REAUTH_REQUIRED));
        assertThat(fixture.calls).isEmpty();
        assertThat(fixture.credentials.hasPassword(contact.user())).isFalse();
    }

    @Test
    @DisplayName("ACC-04 : un compte qui n'est plus actif est refusé en UNAUTHENTICATED")
    void acc04InactiveAccountIsUnauthenticated() {
        UserId gone = new UserId(UUID.randomUUID());

        assertThatThrownBy(() -> handler.define(gone, NEW_PASSWORD))
                .isInstanceOfSatisfying(
                        SealException.class, e -> assertThat(e.code()).isEqualTo(ErrorCode.UNAUTHENTICATED));
    }

    @Test
    @DisplayName("ADR 0055 (décision 12) : un compte qui a déjà un mot de passe passe par le changement")
    void adr0055AlreadySet() {
        AccountContact contact = fixture.active("valentin", true);

        assertThat(handler.define(contact.user(), NEW_PASSWORD)).isEqualTo(new PasswordDefinition.AlreadySet());
        assertThat(fixture.calls).isEmpty();
        assertThat(fixture.credentials.hashes()).containsEntry(contact.user(), "hash(ancien-mot-de-passe-long)");
    }

    @Test
    @DisplayName("AUTH-11 : un mot de passe faible (identifiant, liste noire) est refusé sans rien écrire")
    void auth11WeakPassword() {
        AccountContact contact = fixture.active("valentin", false);

        assertThat(handler.define(contact.user(), "correcthorsebatterystaple"))
                .isEqualTo(new PasswordDefinition.WeakPassword());
        assertThat(fixture.credentials.hasPassword(contact.user())).isFalse();
    }

    @Test
    @DisplayName("AUTH-12 : un mot de passe divulgué est refusé sans rien écrire")
    void auth12CompromisedPassword() {
        AccountContact contact = fixture.active("valentin", false);
        fixture.leaked.add(NEW_PASSWORD);

        assertThat(handler.define(contact.user(), NEW_PASSWORD))
                .isEqualTo(new PasswordDefinition.CompromisedPassword());
        assertThat(fixture.credentials.hasPassword(contact.user())).isFalse();
        assertThat(fixture.calls).noneMatch(call -> call.startsWith("journal") || call.startsWith("courriel"));
    }

    @Test
    @DisplayName("ACC-04, ACC-01 : le mot de passe est défini en version 1, journalisé et annoncé par courriel")
    void acc04DefinesTheFirstPassword() {
        AccountContact contact = fixture.active("valentin", false);

        assertThat(handler.define(contact.user(), NEW_PASSWORD)).isEqualTo(new PasswordDefinition.Defined(1L));
        assertThat(fixture.credentials.hashes()).containsEntry(contact.user(), "hash(" + NEW_PASSWORD + ")");
        assertThat(fixture.calls)
                .contains("journal-changement:" + contact.user().value(), "courriel-changement:" + contact.email());
    }

    @Test
    @DisplayName("ADR 0055 (décision 12) : un mot de passe défini entre-temps par une autre requête n'est pas écrasé")
    void adr0055ConcurrentDefinitionKeepsTheFirst() {
        AccountContact contact = fixture.active("valentin", false);
        fixture.duringHash = () -> fixture.credentials.save(contact.user(), "hash(concurrent)");

        assertThat(handler.define(contact.user(), NEW_PASSWORD)).isEqualTo(new PasswordDefinition.AlreadySet());
        assertThat(fixture.credentials.hashes()).containsEntry(contact.user(), "hash(concurrent)");
    }
}
