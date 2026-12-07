package fr.vlegall.seal.keys.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.application.port.in.RegenerateRecoveryKeyUseCase;
import fr.vlegall.seal.keys.domain.model.RecoveryKeyRegeneration;
import fr.vlegall.seal.keys.domain.model.Vault;
import fr.vlegall.seal.keys.domain.port.out.KeyEventPort;
import fr.vlegall.seal.keys.domain.port.out.SudoModePort;
import fr.vlegall.seal.keys.domain.port.out.VaultRepository;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class RegenerateRecoveryKeyHandler implements RegenerateRecoveryKeyUseCase {

    private final SudoModePort sudo;
    private final VaultRepository vaults;
    private final KeyEventPort events;

    public RegenerateRecoveryKeyHandler(SudoModePort sudo, VaultRepository vaults, KeyEventPort events) {
        this.sudo = sudo;
        this.vaults = vaults;
        this.events = events;
    }

    /**
     * SEC-03 : le mode sudo d'abord (ADR 0034). La version écrite suit l'enregistrée de 1 exactement (ADR 0025, point
     * 6) ; SEC-20 : la nouvelle RK est une rotation de clé, journalisée dans la même transaction.
     */
    @Override
    @Transactional
    public RecoveryKeyRegeneration regenerate(UserId user, Vault vault) {
        sudo.require();
        if (vaults.find(user).isEmpty()) {
            return new RecoveryKeyRegeneration.NoVault();
        }
        if (!vaults.saveWithNewRecoveryKey(user, vault)) {
            return new RecoveryKeyRegeneration.VaultConflict();
        }
        events.recoveryKeyRegenerated(user, vault.version());
        return new RecoveryKeyRegeneration.Regenerated();
    }
}
