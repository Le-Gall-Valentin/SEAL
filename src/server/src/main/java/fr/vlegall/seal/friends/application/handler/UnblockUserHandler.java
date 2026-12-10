package fr.vlegall.seal.friends.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.application.port.in.UnblockUserUseCase;
import fr.vlegall.seal.friends.domain.port.out.BlockRepository;
import org.springframework.transaction.annotation.Transactional;

/** FRD-12, ADR 0056 (décision 6) : débloquer ne rend pas l'amitié ; seules les invitations redeviennent possibles. */
@ApplicationService
public class UnblockUserHandler implements UnblockUserUseCase {

    private final BlockRepository blocks;

    public UnblockUserHandler(BlockRepository blocks) {
        this.blocks = blocks;
    }

    @Override
    @Transactional
    public void unblock(UserId user, UserId target) {
        blocks.unblock(user, target);
    }
}
