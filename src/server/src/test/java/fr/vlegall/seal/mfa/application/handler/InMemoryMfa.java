package fr.vlegall.seal.mfa.application.handler;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.model.StoredTotp;
import fr.vlegall.seal.mfa.domain.port.out.MfaEventPort;
import fr.vlegall.seal.mfa.domain.port.out.RecoveryCodeRepository;
import fr.vlegall.seal.mfa.domain.port.out.SecretSealer;
import fr.vlegall.seal.mfa.domain.port.out.SudoModePort;
import fr.vlegall.seal.mfa.domain.port.out.TotpFactorRepository;
import fr.vlegall.seal.support.MutableClock;
import java.nio.ByteBuffer;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Doublures en mémoire des ports du contexte {@code mfa} (AUTH-40 à AUTH-44), pour tester ses handlers sans Spring ni
 * base : un facteur par compte, des codes de secours hachés, un scelleur lié au compte (comme l'AAD d'AUTH-41), un
 * journal qui note chaque événement et un mode sudo qu'on ouvre ou ferme.
 */
final class InMemoryMfa {

    static final Instant NOW = Instant.parse("2026-12-10T12:00:00Z");

    final MutableClock clock = MutableClock.fixedAt(NOW);
    final List<String> events = new ArrayList<>();
    boolean sudoOpen = true;
    /** Faux : {@code savePending} échoue, comme si une activation concurrente avait gagné. */
    boolean pendingSaves = true;

    private final Map<UserId, Factor> factors = new HashMap<>();
    private final Map<UserId, Map<String, Boolean>> recoveryCodes = new HashMap<>();

    /** Un facteur stocké, son activation et le dernier pas accepté (AUTH-42). */
    private record Factor(
            byte[] sealed,
            @Nullable Instant enabledAt,
            @Nullable UUID lineage,
            @Nullable Instant pendingAt,
            long step) {}

    final SudoModePort sudo = () -> {
        if (!sudoOpen) {
            throw new SealException(ErrorCode.REAUTH_REQUIRED);
        }
    };

    /** Scelle en préfixant l'identifiant du compte ; un autre compte n'ouvre pas le secret (AUTH-41). */
    final SecretSealer sealer = new SecretSealer() {
        @Override
        public byte[] seal(UserId owner, byte[] secret) {
            return ByteBuffer.allocate(16 + secret.length)
                    .putLong(owner.value().getMostSignificantBits())
                    .putLong(owner.value().getLeastSignificantBits())
                    .put(secret)
                    .array();
        }

        @Override
        public Optional<byte[]> open(UserId owner, byte[] sealed) {
            byte[] prefix = Arrays.copyOf(seal(owner, new byte[0]), 16);
            return sealed.length > 16 && Arrays.equals(prefix, Arrays.copyOf(sealed, 16))
                    ? Optional.of(Arrays.copyOfRange(sealed, 16, sealed.length))
                    : Optional.empty();
        }
    };

    final TotpFactorRepository totp = new TotpFactorRepository() {
        @Override
        public Optional<StoredTotp> lock(UserId user) {
            return Optional.ofNullable(factors.get(user))
                    .map(f -> new StoredTotp(f.sealed(), f.enabledAt() != null, f.lineage(), f.pendingAt()));
        }

        @Override
        public Optional<Instant> enabledAt(UserId user) {
            return Optional.ofNullable(factors.get(user)).map(Factor::enabledAt);
        }

        @Override
        public boolean savePending(UserId user, byte[] sealedSecret, UUID lineage, Instant now) {
            if (!pendingSaves || enabledAt(user).isPresent()) {
                return false;
            }
            factors.put(user, new Factor(sealedSecret, null, lineage, now, -1));
            return true;
        }

        @Override
        public boolean enable(UserId user, byte[] sealedSecret, long step, Instant now) {
            Factor factor = factors.get(user);
            if (factor == null || factor.enabledAt() != null || !Arrays.equals(factor.sealed(), sealedSecret)) {
                return false;
            }
            factors.put(user, new Factor(sealedSecret, now, null, null, step));
            return true;
        }

        @Override
        public boolean acceptStep(UserId user, long step) {
            Factor factor = factors.get(user);
            if (factor == null || step <= factor.step()) {
                return false;
            }
            factors.put(user, new Factor(factor.sealed(), factor.enabledAt(), null, null, step));
            return true;
        }

        @Override
        public void forget(UserId user) {
            factors.remove(user);
        }
    };

    final RecoveryCodeRepository codes = new RecoveryCodeRepository() {
        @Override
        public void renew(UserId user, List<byte[]> hashes) {
            Map<String, Boolean> fresh = new HashMap<>();
            hashes.forEach(hash -> fresh.put(Arrays.toString(hash), false));
            recoveryCodes.put(user, fresh);
        }

        @Override
        public boolean consume(UserId user, byte[] hash, Instant now) {
            Map<String, Boolean> owned = recoveryCodes.getOrDefault(user, Map.of());
            String key = Arrays.toString(hash);
            if (!Boolean.FALSE.equals(owned.get(key))) {
                return false;
            }
            owned.put(key, true);
            return true;
        }

        @Override
        public int unused(UserId user) {
            return (int) recoveryCodes.getOrDefault(user, Map.of()).values().stream()
                    .filter(used -> !used)
                    .count();
        }

        @Override
        public void forgetAll(UserId user) {
            recoveryCodes.remove(user);
        }
    };

    final MfaEventPort journal = new MfaEventPort() {
        @Override
        public void totpEnabled(UserId user) {
            events.add("TOTP_ENABLED");
        }

        @Override
        public void totpDisabled(UserId user) {
            events.add("TOTP_DISABLED");
        }

        @Override
        public void recoveryCodesRegenerated(UserId user) {
            events.add("RECOVERY_CODES_REGENERATED");
        }

        @Override
        public void secondFactorFailed(UserId user) {
            events.add("LOGIN_FAILED:totp");
        }
    };

    static UserId user() {
        return new UserId(UUID.randomUUID());
    }
}
