package fr.vlegall.seal.identity.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.Account;
import fr.vlegall.seal.identity.domain.model.AccountStatus;
import fr.vlegall.seal.identity.domain.model.InvitationPolicy;
import fr.vlegall.seal.identity.domain.model.Preferences;
import fr.vlegall.seal.identity.domain.model.PrivacySettings;
import java.util.UUID;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** ACC-05, ACC-06, ADR 0056 (décision 3) : préférences et confidentialité, branches de refus d'abord (SEC-03). */
class AccountSettingsHandlersTest {

    private final InMemoryIdentity identity = new InMemoryIdentity();
    private final AccountPreferencesHandler preferences =
            new AccountPreferencesHandler(identity.users(), identity.settings());
    private final AccountPrivacyHandler privacy = new AccountPrivacyHandler(identity.users(), identity.settings());

    private static final Preferences DARK = new Preferences(
            "dark", "en", "large", "compact", "ctrlEnter", "h12", new Preferences.Notifications(true, false, true), 1);
    private static final PrivacySettings CLOSED = new PrivacySettings(InvitationPolicy.NOBODY, false, false);

    private static void refused(ThrowingCallable call, ErrorCode code) {
        assertThatThrownBy(call)
                .isInstanceOfSatisfying(
                        SealException.class, e -> assertThat(e.code()).isEqualTo(code));
    }

    @Test
    @DisplayName("SEC-03 : un compte en attente ne lit ni n'écrit ses réglages, même si la règle d'URL laissait passer")
    void sec03PendingAccountIsRefused() {
        UserId user = identity.add("attente", "a@exemple.ca", AccountStatus.PENDING_EMAIL)
                .id();

        refused(() -> preferences.preferences(user), ErrorCode.FORBIDDEN);
        refused(() -> preferences.replace(user, DARK), ErrorCode.FORBIDDEN);
        refused(() -> privacy.privacy(user), ErrorCode.FORBIDDEN);
        refused(() -> privacy.replace(user, CLOSED), ErrorCode.FORBIDDEN);
        assertThat(identity.preferences).isEmpty();
        assertThat(identity.policies).isEmpty();
    }

    @Test
    @DisplayName("SEC-03 : un compte supprimé ou inconnu n'obtient rien (échec fermé)")
    void sec03UnknownOrDeletedAccountIsUnauthenticated() {
        UserId deleted =
                identity.add("parti", "p@exemple.ca", AccountStatus.DELETED).id();

        for (UserId user : new UserId[] {deleted, new UserId(UUID.randomUUID())}) {
            refused(() -> preferences.preferences(user), ErrorCode.UNAUTHENTICATED);
            refused(() -> preferences.replace(user, DARK), ErrorCode.UNAUTHENTICATED);
            refused(() -> privacy.privacy(user), ErrorCode.UNAUTHENTICATED);
            refused(() -> privacy.replace(user, CLOSED), ErrorCode.UNAUTHENTICATED);
        }
        assertThat(identity.preferences).isEmpty();
    }

    @Test
    @DisplayName("ACC-05, ACC-06 : un compte actif lit les défauts, puis ce qu'il a enregistré")
    void acc05Acc06ActiveAccountReadsAndReplaces() {
        Account account = identity.add("valentin", "v@exemple.ca", AccountStatus.ACTIVE);

        assertThat(preferences.preferences(account.id())).isEqualTo(Preferences.DEFAULTS);
        assertThat(privacy.privacy(account.id())).isEqualTo(PrivacySettings.DEFAULTS);

        assertThat(preferences.replace(account.id(), DARK)).isEqualTo(DARK);
        assertThat(privacy.replace(account.id(), CLOSED)).isEqualTo(CLOSED);
        assertThat(preferences.preferences(account.id())).isEqualTo(DARK);
        assertThat(privacy.privacy(account.id())).isEqualTo(CLOSED);
    }
}
