package fr.vlegall.seal.identity.infrastructure.web;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.application.port.in.DeleteAccountUseCase;
import fr.vlegall.seal.identity.domain.model.AccountDeletion;
import fr.vlegall.seal.identity.infrastructure.web.dto.DeleteAccountRequest;
import fr.vlegall.seal.security.session.SessionEstablisher;
import fr.vlegall.seal.security.session.SessionRevocation;
import fr.vlegall.seal.security.web.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * ACC-07, ADR 0055, section 14.2 : suppression du compte. La règle d'accès est dans {@code SecurityConfig} : session
 * complète seulement ; le mode sudo est vérifié par le handler (SEC-03).
 */
@RestController
@RequestMapping("/api/v1/account")
public class AccountDeletionController {

    private final DeleteAccountUseCase deletion;
    private final SessionRevocation revocation;
    private final SessionEstablisher sessions;

    public AccountDeletionController(
            DeleteAccountUseCase deletion, SessionRevocation revocation, SessionEstablisher sessions) {
        this.deletion = deletion;
        this.revocation = revocation;
        this.sessions = sessions;
    }

    /**
     * Hors de toute transaction. 204 : après la validation, toutes les sessions du compte sont révoquées, leurs
     * WebSockets fermées (4401), et les cookies de celle-ci expirés ; 400 {@code VALIDATION_FAILED} pour un identifiant
     * qui n'est pas le sien, 403 {@code REAUTH_REQUIRED} hors sudo, 409 {@code STALE_GROUP_STATE} tant que le compte est
     * membre actif d'un groupe.
     */
    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(
            @CurrentUser UserId user,
            @Valid @RequestBody DeleteAccountRequest body,
            HttpServletRequest request,
            HttpServletResponse response) {
        switch (deletion.terminate(user, body.username())) {
            case AccountDeletion.Deleted deleted -> {
                revocation.revokeAll(user);
                sessions.close(request, response);
            }
            case AccountDeletion.WrongUsername wrong ->
                throw new SealException(ErrorCode.VALIDATION_FAILED, "username");
            case AccountDeletion.ActiveGroupMember member -> throw new SealException(ErrorCode.STALE_GROUP_STATE);
        }
    }
}
