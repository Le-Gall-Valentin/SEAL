package fr.vlegall.seal.friends.infrastructure.web;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.application.port.in.BlockUserUseCase;
import fr.vlegall.seal.friends.application.port.in.BlockedUsersQuery;
import fr.vlegall.seal.friends.application.port.in.UnblockUserUseCase;
import fr.vlegall.seal.friends.infrastructure.web.dto.BlockBody;
import fr.vlegall.seal.friends.infrastructure.web.dto.BlockedUserView;
import fr.vlegall.seal.security.web.CurrentUser;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** FRD-12, section 14.2 du CDC et ADR 0056 (décision 6) : blocages du compte, pour la seule session complète. */
@RestController
@RequestMapping("/api/v1/account/blocks")
public class BlocksController {

    private final BlockUserUseCase blocking;
    private final UnblockUserUseCase unblocking;
    private final BlockedUsersQuery blocked;

    public BlocksController(BlockUserUseCase blocking, UnblockUserUseCase unblocking, BlockedUsersQuery blocked) {
        this.blocking = blocking;
        this.unblocking = unblocking;
        this.blocked = blocked;
    }

    @GetMapping
    public List<BlockedUserView> list(@CurrentUser UserId user) {
        return blocked.blocked(user).stream().map(BlockedUserView::of).toList();
    }

    /** 204 même si le compte était déjà bloqué ; 400 pour soi-même ; 404 pour un compte absent ou inactif. */
    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void block(@CurrentUser UserId user, @Valid @RequestBody BlockBody body) {
        switch (blocking.block(user, new UserId(body.userId()))) {
            case BLOCKED -> {}
            case SELF -> throw new SealException(ErrorCode.VALIDATION_FAILED);
            case NOT_FOUND -> throw new SealException(ErrorCode.NOT_FOUND);
        }
    }

    /** 204 même sans blocage : rien n'apprend à l'appelant ce qu'il ne sait déjà. */
    @DeleteMapping("/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unblock(@CurrentUser UserId user, @PathVariable UUID userId) {
        unblocking.unblock(user, new UserId(userId));
    }
}
