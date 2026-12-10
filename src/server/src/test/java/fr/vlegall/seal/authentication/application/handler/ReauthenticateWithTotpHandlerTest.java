package fr.vlegall.seal.authentication.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** AUTH-55, ADR 0055 : le TOTP ouvre le mode sudo par la seule vérification de {@code mfa}. */
class ReauthenticateWithTotpHandlerTest {

    private final List<String> checked = new ArrayList<>();
    private final UserId user = new UserId(UUID.randomUUID());
    private final ReauthenticateWithTotpHandler handler = new ReauthenticateWithTotpHandler((who, code) -> {
        checked.add(who.value() + ":" + code);
        return "123456".equals(code);
    });

    @Test
    @DisplayName("AUTH-55 : un code refusé par mfa n'ouvre pas le mode sudo ; un code accepté l'ouvre")
    void auth55DelegatesTheVerdictToMfa() {
        assertThat(handler.reauthenticate(user, "000000")).isFalse();
        assertThat(handler.reauthenticate(user, "123456")).isTrue();
        assertThat(checked).containsExactly(user.value() + ":000000", user.value() + ":123456");
    }
}
