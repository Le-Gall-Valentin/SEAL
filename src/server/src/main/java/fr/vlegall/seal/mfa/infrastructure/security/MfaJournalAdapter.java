package fr.vlegall.seal.mfa.infrastructure.security;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.port.out.MfaEventPort;
import fr.vlegall.seal.security.journal.SecurityEvent;
import fr.vlegall.seal.security.journal.SecurityEventType;
import fr.vlegall.seal.security.journal.SecurityJournal;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * SEC-20 : changements du TOTP et seconds facteurs refusés dans {@code security_events}, dans la transaction du cas
 * d'usage.
 */
@Component
public class MfaJournalAdapter implements MfaEventPort {

    private final SecurityJournal journal;

    public MfaJournalAdapter(SecurityJournal journal) {
        this.journal = journal;
    }

    @Override
    public void totpEnabled(UserId user) {
        record(SecurityEventType.TOTP_ENABLED, user);
    }

    @Override
    public void totpDisabled(UserId user) {
        record(SecurityEventType.TOTP_DISABLED, user);
    }

    @Override
    public void recoveryCodesRegenerated(UserId user) {
        record(SecurityEventType.RECOVERY_CODES_REGENERATED, user);
    }

    /** SEC-21 : la méthode seulement, jamais le code saisi. */
    @Override
    public void secondFactorFailed(UserId user) {
        journal.recordInTransaction(new SecurityEvent(SecurityEventType.LOGIN_FAILED, user, Map.of("method", "totp")));
    }

    private void record(SecurityEventType type, UserId user) {
        journal.recordInTransaction(new SecurityEvent(type, user, Map.of()));
    }
}
