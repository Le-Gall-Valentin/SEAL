package fr.vlegall.seal.authentication.infrastructure.web;

import fr.vlegall.seal.authentication.application.port.in.LinkIdentityUseCase;
import fr.vlegall.seal.authentication.application.port.in.LoginMethodsQuery;
import fr.vlegall.seal.authentication.application.port.in.UnlinkIdentityUseCase;
import fr.vlegall.seal.authentication.domain.model.LinkStart;
import fr.vlegall.seal.authentication.domain.model.Unlinking;
import fr.vlegall.seal.authentication.infrastructure.security.PendingOAuthLink;
import fr.vlegall.seal.authentication.infrastructure.web.dto.LoginMethodsResponse;
import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.security.web.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Comptes liés (14.2 du CDC, ADR 0035 point 2, ADR 0055). La règle d'accès est dans {@code SecurityConfig} : session
 * complète seulement ; le mode sudo est vérifié par les handlers (SEC-03). Le contexte {@code authentication} possède le
 * mot de passe et les liaisons OAuth (ADR 0008).
 */
@RestController
@RequestMapping("/api/v1/account")
public class AccountIdentitiesController {

    private final LoginMethodsQuery methods;
    private final LinkIdentityUseCase linking;
    private final UnlinkIdentityUseCase unlinking;
    private final PendingOAuthLink links;

    public AccountIdentitiesController(
            LoginMethodsQuery methods,
            LinkIdentityUseCase linking,
            UnlinkIdentityUseCase unlinking,
            PendingOAuthLink links) {
        this.methods = methods;
        this.linking = linking;
        this.unlinking = unlinking;
        this.links = links;
    }

    /** AUTH-55, ADR 0035 : ce que la ré-authentification peut proposer à ce compte ; ACC-04 : courriel et date. */
    @GetMapping("/identities")
    public LoginMethodsResponse identities(@CurrentUser UserId user) {
        return LoginMethodsResponse.of(methods.of(user));
    }

    /**
     * ACC-04 : 204, la session est marquée pour une liaison avec ce fournisseur, et le client navigue vers
     * {@code /oauth2/authorization/{provider}} ; 403 {@code REAUTH_REQUIRED} hors sudo, 404 {@code NOT_FOUND} pour un
     * fournisseur non configuré, 409 {@code OAUTH_ALREADY_LINKED} s'il est déjà lié au compte.
     */
    @PostMapping("/identities/{provider}/link")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void link(@CurrentUser UserId user, @PathVariable String provider, HttpServletRequest request) {
        switch (linking.begin(user, provider)) {
            case LinkStart.Ready ready ->
                links.remember(request, user, ready.provider().registrationId());
            case LinkStart.UnknownProvider unknown -> throw new SealException(ErrorCode.NOT_FOUND);
            case LinkStart.AlreadyLinked linked -> throw new SealException(ErrorCode.OAUTH_ALREADY_LINKED);
        }
    }

    /**
     * ACC-04 : 204 ; 403 {@code REAUTH_REQUIRED} hors sudo, 404 {@code NOT_FOUND} pour un fournisseur non lié, 409
     * {@code LAST_LOGIN_METHOD} pour la dernière méthode de connexion d'un compte sans mot de passe.
     */
    @DeleteMapping("/identities/{provider}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unlink(@CurrentUser UserId user, @PathVariable String provider) {
        switch (unlinking.unlink(user, provider)) {
            case Unlinking.Unlinked unlinked -> {}
            case Unlinking.NotLinked none -> throw new SealException(ErrorCode.NOT_FOUND);
            case Unlinking.LastLoginMethod last -> throw new SealException(ErrorCode.LAST_LOGIN_METHOD);
        }
    }
}
