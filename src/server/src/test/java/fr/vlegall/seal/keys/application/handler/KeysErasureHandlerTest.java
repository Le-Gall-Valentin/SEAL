package fr.vlegall.seal.keys.application.handler;

import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.domain.port.out.CertificationPort;
import fr.vlegall.seal.keys.domain.port.out.ChallengeRepository;
import fr.vlegall.seal.keys.domain.port.out.SubkeyRepository;
import fr.vlegall.seal.keys.domain.port.out.VaultRepository;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;

/** ACC-07, KEY-05, KEY-13 : l'effacement des clés, sous le verrou de compte, puis le retrait du certificat. */
class KeysErasureHandlerTest {

    private final SubkeyRepository subkeys = mock(SubkeyRepository.class);
    private final VaultRepository vaults = mock(VaultRepository.class);
    private final ChallengeRepository challenges = mock(ChallengeRepository.class);
    private final CertificationPort certification = mock(CertificationPort.class);
    private final KeysErasureHandler handler = new KeysErasureHandler(subkeys, vaults, challenges, certification);

    @Test
    @DisplayName("ACC-07, KEY-05 : le verrou de compte d'abord, puis sous-clés, coffre, défis et certificat")
    void acc07LocksTheAccountBeforeWiping() {
        UserId user = new UserId(UUID.randomUUID());

        handler.wipe(user);

        InOrder order = inOrder(subkeys, vaults, challenges, certification);
        order.verify(subkeys).lockAccount(user);
        order.verify(subkeys).forgetAll(user);
        order.verify(vaults).forget(user);
        order.verify(challenges).forgetAll(user);
        order.verify(certification).retire(user);
        order.verifyNoMoreInteractions();
    }
}
