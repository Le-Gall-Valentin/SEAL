package fr.vlegall.seal.security.session;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.security.journal.SecurityEvent;
import fr.vlegall.seal.security.journal.SecurityEventType;
import fr.vlegall.seal.security.journal.SecurityJournal;
import jakarta.servlet.http.HttpSession;
import java.time.Instant;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;
import org.springframework.stereotype.Component;

/**
 * AUTH-50 : révoque les sessions d'un compte, retrouvées en base par le nom du principal, l'identifiant du compte
 * ({@link SealPrincipal#getName()}).
 *
 * <p>Un renommage est une migration (ADR 0045) : l'ancienne ligne de la session courante disparaît aussitôt et la
 * nouvelle n'est écrite qu'à la fin de la requête. {@link #revokeOthers} ne la supprime donc ni avant ni après.
 * Une révocation qui fait tomber au moins une session est journalisée (SEC-20), hors de toute transaction. Comme pour
 * un dépassement de limite (ADR 0013, point 3), un journal indisponible n'annule rien : les sessions sont déjà
 * supprimées, et l'échec est écrit en erreur (A10).
 */
@Component
public final class SessionRevocation {

    private static final Logger LOG = LoggerFactory.getLogger(SessionRevocation.class);

    private final FindByIndexNameSessionRepository<? extends Session> sessions;
    private final SecurityJournal journal;
    private final ApplicationEventPublisher events;
    private final RevokedLineages lineages;

    public SessionRevocation(
            FindByIndexNameSessionRepository<? extends Session> sessions,
            SecurityJournal journal,
            ApplicationEventPublisher events,
            RevokedLineages lineages) {
        this.sessions = sessions;
        this.journal = journal;
        this.events = events;
        this.lineages = lineages;
    }

    /** AUTH-54 : une session active du compte, vue par sa lignée. */
    public record ActiveSession(SessionLineage lineage, Instant createdAt, Instant lastActiveAt) {}

    /**
     * AUTH-54, ADR 0055 : les sessions du compte, une par lignée (la plus récente si une migration en laisse deux un
     * instant), de la plus récemment active à la plus ancienne. Une session sans lignée n'a encore servi aucune requête
     * depuis l'ADR 0055 : elle n'est pas listée, et {@link #revokeOthers} la ferme quand même. La session courante est
     * active à {@code currentAccess} : la base ne garde son dernier accès qu'à la fin de la requête.
     */
    public List<ActiveSession> list(UserId user, String currentSessionId, Instant currentAccess) {
        Map<UUID, ActiveSession> byLineage = new HashMap<>();
        for (Map.Entry<String, ? extends Session> entry :
                sessions.findByPrincipalName(user.value().toString()).entrySet()) {
            Session session = entry.getValue();
            Instant lastActive =
                    entry.getKey().equals(currentSessionId) ? currentAccess : session.getLastAccessedTime();
            SessionLineage.of(session)
                    .ifPresent(lineage -> byLineage.merge(
                            lineage.id(),
                            new ActiveSession(lineage, SessionOrigin.createdAt(session), lastActive),
                            (kept, other) -> kept.lastActiveAt().isAfter(other.lastActiveAt()) ? kept : other));
        }
        return byLineage.values().stream()
                .sorted(Comparator.comparing(ActiveSession::lastActiveAt).reversed())
                .toList();
    }

    /**
     * AUTH-54, ADR 0055 (décision 8) : révoque les sessions de cette lignée du compte ; faux si aucune n'est active.
     * La lignée est inscrite, sous ce compte seulement, avant la suppression, et même si aucune session ne la porte : une
     * session en pleine migration (ancienne ligne supprimée, nouvelle pas encore écrite) est refusée par
     * {@link SessionLineageFilter} une fois réécrite (ADR 0045). L'appelant limite les révocations (15.2), contre le
     * remplissage de la table (A06).
     */
    public boolean revokeLineage(UserId user, UUID lineage) {
        List<String> ids = sessions.findByPrincipalName(user.value().toString()).entrySet().stream()
                .filter(entry -> SessionLineage.of(entry.getValue())
                        .map(found -> found.id().equals(lineage))
                        .orElse(false))
                .map(Map.Entry::getKey)
                .toList();
        lineages.revoke(user, Set.of(lineage));
        revoke(user, ids);
        return !ids.isEmpty();
    }

    /** Toutes les sessions du compte sauf la session courante (AUTH-16, ADR 0021 point 4). */
    public void revokeOthers(UserId user, HttpSession current) {
        revokeOthers(
                user,
                current.getId(),
                SessionLineage.of(current).map(SessionLineage::id).orElse(null));
    }

    /**
     * Toutes les sessions du compte sauf {@code currentSessionId} et celles de sa lignée (AUTH-16, ADR 0021 point 4) :
     * une requête concurrente peut avoir renommé la session courante, dont la nouvelle ligne porte la même lignée (ADR
     * 0055, décision 14).
     */
    public void revokeOthers(UserId user, String currentSessionId, @Nullable UUID currentLineage) {
        Map<String, ? extends Session> found =
                sessions.findByPrincipalName(user.value().toString());
        Map<String, Session> others = new HashMap<>();
        found.forEach((id, session) -> {
            boolean sameLineage = currentLineage != null
                    && SessionLineage.of(session)
                            .map(lineage -> lineage.id().equals(currentLineage))
                            .orElse(false);
            if (!id.equals(currentSessionId) && !sameLineage) {
                others.put(id, session);
            }
        });
        recordLineages(user, others.values());
        revoke(user, List.copyOf(others.keySet()));
    }

    /**
     * AUTH-24, TRN-12, ADR 0055 : ferme les WebSockets des autres sessions du compte, sans les révoquer. Après
     * l'activation du TOTP, elles n'ont plus le facteur exigé : leur poignée de main suivante est refusée et leurs API
     * répondent {@code MFA_REQUIRED}.
     */
    public void disconnectOthers(UserId user, String currentSessionId) {
        Set<String> others = sessions.findByPrincipalName(user.value().toString()).keySet().stream()
                .filter(id -> !id.equals(currentSessionId))
                .collect(Collectors.toUnmodifiableSet());
        if (!others.isEmpty()) {
            events.publishEvent(new SessionsEndedEvent(others));
        }
    }

    /** Toutes les sessions du compte (AUTH-70). */
    public void revokeAll(UserId user) {
        Map<String, ? extends Session> found =
                sessions.findByPrincipalName(user.value().toString());
        recordLineages(user, found.values());
        revoke(user, List.copyOf(found.keySet()));
    }

    /** ADR 0055 : les lignées des sessions révoquées sont inscrites, contre une migration en cours (ADR 0045). */
    private void recordLineages(UserId user, Collection<? extends Session> revoked) {
        Set<UUID> ids = revoked.stream()
                .map(SessionLineage::of)
                .flatMap(Optional::stream)
                .map(SessionLineage::id)
                .collect(Collectors.toUnmodifiableSet());
        if (!ids.isEmpty()) {
            lineages.revoke(user, ids);
        }
    }

    private void revoke(UserId user, List<String> ids) {
        if (ids.isEmpty()) {
            return;
        }
        ids.forEach(sessions::deleteById);
        // TRN-12 : les WebSockets de ces sessions se ferment aussitôt (ADR 0043, point 5).
        events.publishEvent(new SessionsEndedEvent(Set.copyOf(ids)));
        try {
            journal.recordStandalone(new SecurityEvent(
                    SecurityEventType.SESSION_REVOKED, user, Map.of("sessions", Integer.toString(ids.size()))));
        } catch (RuntimeException e) {
            LOG.error("Journal de sécurité indisponible : révocation de sessions non enregistrée", e);
        }
    }
}
