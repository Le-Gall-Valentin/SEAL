package fr.vlegall.seal.keys.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.application.port.in.EraseKeysUseCase;
import fr.vlegall.seal.keys.domain.port.out.CertificationPort;
import fr.vlegall.seal.keys.domain.port.out.ChallengeRepository;
import fr.vlegall.seal.keys.domain.port.out.SubkeyRepository;
import fr.vlegall.seal.keys.domain.port.out.VaultRepository;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class KeysErasureHandler implements EraseKeysUseCase {

    private final SubkeyRepository subkeys;
    private final VaultRepository vaults;
    private final ChallengeRepository challenges;
    private final CertificationPort certification;

    public KeysErasureHandler(
            SubkeyRepository subkeys,
            VaultRepository vaults,
            ChallengeRepository challenges,
            CertificationPort certification) {
        this.subkeys = subkeys;
        this.vaults = vaults;
        this.challenges = challenges;
        this.certification = certification;
    }

    /** Le verrou de compte de {@code keys} sérialise l'effacement avec une publication concurrente (KEY-05). */
    @Override
    @Transactional
    public void wipe(UserId user) {
        subkeys.lockAccount(user);
        subkeys.forgetAll(user);
        vaults.forget(user);
        challenges.forgetAll(user);
        certification.retire(user);
    }
}
