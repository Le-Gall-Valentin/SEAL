package fr.vlegall.seal.authentication.infrastructure.web;

import fr.vlegall.seal.authentication.application.port.in.SecurityEventsQuery;
import fr.vlegall.seal.authentication.domain.model.SecurityEventEntry;
import fr.vlegall.seal.common.Page;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.common.web.PageView;
import fr.vlegall.seal.security.web.CurrentUser;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * ACC-08, ADR 0058, section 14.2 : journal de sécurité du compte de la session. La règle d'accès est dans
 * {@code SecurityConfig} : session complète seulement ; la lecture ne porte que sur le compte de la session (SEC-03).
 */
@RestController
@RequestMapping("/api/v1/account/security-events")
public class SecurityEventsController {

    /** ADR 0058, décision 1 : la carte montre les 20 derniers événements. */
    static final int DEFAULT_LIMIT = 20;

    private final SecurityEventsQuery query;

    public SecurityEventsController(SecurityEventsQuery query) {
        this.query = query;
    }

    /** Un événement, dates en ISO 8601 UTC. */
    public record SecurityEventView(
            UUID id,
            // API-03, ADR 0058 (décision 10) : la liste blanche des types montrés, comparée par le test de contrat du
            // client ; SecurityEventHistoryTest la garde égale à celle du journal.
            @Schema(
                    allowableValues = {
                        "ACCOUNT_REGISTERED",
                        "LOGIN_SUCCEEDED",
                        "LOGIN_FAILED",
                        "LOGOUT",
                        "SESSION_REVOKED",
                        "PASSWORD_CHANGED",
                        "PASSWORD_RESET",
                        "EMAIL_CHANGED",
                        "TOTP_ENABLED",
                        "TOTP_DISABLED",
                        "RECOVERY_CODES_REGENERATED",
                        "OAUTH_LINKED",
                        "OAUTH_UNLINKED",
                        "IDENTITY_KEY_PUBLISHED",
                        "IDENTITY_KEY_RESET",
                        "RECOVERY_KEY_REGENERATED",
                        "RATE_LIMIT_EXCEEDED"
                    })
            String type,

            Instant occurredAt,
            @Nullable String ipPrefix,
            @Nullable String browser,
            @Nullable String os,
            @Nullable String detail) {

        static SecurityEventView of(SecurityEventEntry entry) {
            return new SecurityEventView(
                    entry.id(),
                    entry.type(),
                    entry.occurredAt(),
                    entry.ipPrefix(),
                    entry.browser(),
                    entry.os(),
                    entry.detail());
        }
    }

    @GetMapping
    public PageView<SecurityEventView> list(
            @CurrentUser UserId user,
            @RequestParam Optional<UUID> before,
            @RequestParam(defaultValue = "" + DEFAULT_LIMIT) @Min(1) @Max(Page.MAX_LIMIT) int limit) {
        return PageView.of(query.list(user, before, limit), SecurityEventView::of);
    }
}
