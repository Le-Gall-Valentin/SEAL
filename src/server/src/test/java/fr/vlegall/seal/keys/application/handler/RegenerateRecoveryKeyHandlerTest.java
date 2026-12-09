package fr.vlegall.seal.keys.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.domain.model.RecoveryKeyRegeneration;
import fr.vlegall.seal.keys.domain.model.SavedVault;
import fr.vlegall.seal.keys.domain.model.SignedStructure;
import fr.vlegall.seal.keys.domain.model.Vault;
import fr.vlegall.seal.keys.domain.port.out.KeyEventPort;
import fr.vlegall.seal.keys.domain.port.out.VaultRepository;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("KEY-35 : régénération de la clé de récupération")
class RegenerateRecoveryKeyHandlerTest {

    private static final UserId USER = new UserId(UUID.fromString("0192f7a1-ffff-7000-8000-00000000a11c"));
    private static final Instant CREATED = Instant.parse("2026-12-01T10:00:00Z");

    private final Map<UserId, Vault> stored = new HashMap<>();
    private final List<String> calls = new ArrayList<>();
    private final List<String> events = new ArrayList<>();
    private boolean sudo = true;

    private final VaultRepository vaults = new VaultRepository() {
        @Override
        public Optional<SavedVault> find(UserId user) {
            calls.add("find");
            return Optional.ofNullable(stored.get(user)).map(vault -> new SavedVault(vault, CREATED));
        }

        @Override
        public boolean save(UserId user, Vault vault) {
            throw new AssertionError("KEY-35 : la rotation ne date pas la clé de récupération");
        }

        @Override
        public boolean saveWithNewRecoveryKey(UserId user, Vault vault) {
            calls.add("replace/" + vault.version());
            Vault current = stored.get(user);
            if (current == null || vault.version() != current.version() + 1) {
                return false;
            }
            stored.put(user, vault);
            return true;
        }

        @Override
        public void forget(UserId user) {
            throw new UnsupportedOperationException("ACC-07 : testé en intégration");
        }
    };

    private RegenerateRecoveryKeyHandler handler() {
        KeyEventPort journal = new KeyEventPort() {
            @Override
            public void identityPublished(UserId user, byte[] serial) {}

            @Override
            public void identityReset(UserId user, byte[] serial, Optional<byte[]> revoked) {}

            @Override
            public void subkeyPublished(UserId user, byte[] ekId) {}

            @Override
            public void recoveryKeyRegenerated(UserId user, long vaultVersion) {
                events.add(user.value() + "/" + vaultVersion);
            }

            @Override
            public void signatureRejected(UserId user, SignedStructure structure) {}
        };
        return new RegenerateRecoveryKeyHandler(
                () -> {
                    if (!sudo) {
                        throw new SealException(ErrorCode.REAUTH_REQUIRED);
                    }
                },
                vaults,
                journal);
    }

    private static Vault vault(long version, int marker) {
        byte[] blob = new byte[16];
        blob[0] = (byte) marker;
        return new Vault(version, new byte[32], new byte[12], new byte[48], new byte[12], blob);
    }

    @Test
    @DisplayName("KEY-35, SEC-20 : en mode sudo, la version suivante remplace le coffre, datée, et la rotation est"
            + " journalisée")
    void key35RegenerationReplacesTheVault() {
        stored.put(USER, vault(4, 1));

        assertThat(handler().regenerate(USER, vault(5, 2))).isInstanceOf(RecoveryKeyRegeneration.Regenerated.class);
        assertThat(stored.get(USER).blob()[0]).isEqualTo((byte) 2);
        assertThat(calls).containsExactly("find", "replace/5");
        assertThat(events).containsExactly(USER.value() + "/5");
    }

    @Test
    @DisplayName("AUTH-55 : hors du mode sudo, 403 REAUTH_REQUIRED avant toute lecture")
    void auth55RegenerationNeedsSudoFirst() {
        stored.put(USER, vault(4, 1));
        sudo = false;

        assertThatThrownBy(() -> handler().regenerate(USER, vault(5, 2)))
                .isInstanceOfSatisfying(
                        SealException.class, error -> assertThat(error.code()).isEqualTo(ErrorCode.REAUTH_REQUIRED));
        assertThat(calls).isEmpty();
        assertThat(events).isEmpty();
    }

    @Test
    @DisplayName("KEY-35 : sans coffre, rien à régénérer ; une version qui ne suit pas est un conflit ; rien n'est"
            + " journalisé")
    void key35RefusalsAreNotJournaled() {
        assertThat(handler().regenerate(USER, vault(1, 2))).isInstanceOf(RecoveryKeyRegeneration.NoVault.class);
        assertThat(calls).containsExactly("find");

        stored.put(USER, vault(4, 1));
        assertThat(handler().regenerate(USER, vault(4, 2))).isInstanceOf(RecoveryKeyRegeneration.VaultConflict.class);
        assertThat(stored.get(USER).blob()[0]).isEqualTo((byte) 1);
        assertThat(events).isEmpty();
    }
}
