package fr.vlegall.seal.security.session;

import fr.vlegall.seal.security.web.UserAgentHeader;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.io.Serial;
import java.io.Serializable;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.session.Session;

/**
 * AUTH-54, ADR 0055 (décision 8) : lignée d'une session, gravée à son ouverture et reportée par chaque migration avec
 * les autres attributs (ADR 0045). Son {@code id} est l'identifiant public de {@code GET /account/sessions}, jamais
 * l'identifiant du cookie ; l'appareil et l'IP tronquée sont lus à l'ouverture.
 */
public record SessionLineage(
        UUID id, UserAgentSummary device, @Nullable String ip) implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    /** Attribut de session. */
    public static final String ATTRIBUTE = SessionLineage.class.getName();

    public SessionLineage {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(device, "device");
    }

    /** Une lignée neuve, pour la session que cette requête ouvre. */
    public static SessionLineage start(HttpServletRequest request) {
        return new SessionLineage(
                UUID.randomUUID(),
                UserAgentSummary.of(UserAgentHeader.of(request)),
                TruncatedIp.of(request.getRemoteAddr()));
    }

    /** La lignée d'une session de servlet, si elle en a une. */
    public static Optional<SessionLineage> of(@Nullable HttpSession session) {
        return session != null && session.getAttribute(ATTRIBUTE) instanceof SessionLineage lineage
                ? Optional.of(lineage)
                : Optional.empty();
    }

    /** La lignée d'une session de Spring Session, si elle en a une. */
    public static Optional<SessionLineage> of(Session session) {
        return session.getAttribute(ATTRIBUTE) instanceof SessionLineage lineage
                ? Optional.of(lineage)
                : Optional.empty();
    }
}
