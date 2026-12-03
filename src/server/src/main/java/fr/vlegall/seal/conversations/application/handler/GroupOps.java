package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.GroupJournal;
import fr.vlegall.seal.conversations.domain.model.GroupOp;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;
import fr.vlegall.seal.conversations.domain.model.GroupOpType;
import fr.vlegall.seal.conversations.domain.model.GroupState;
import fr.vlegall.seal.conversations.domain.model.SignedGroupOp;
import fr.vlegall.seal.conversations.domain.port.out.ActorCertificatePort;
import fr.vlegall.seal.conversations.domain.port.out.GroupOpNotificationPort;
import fr.vlegall.seal.conversations.domain.port.out.GroupOpRepository;
import fr.vlegall.seal.crypto.Ed25519;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * GRP-10, GRP-11 (ADR 0051, décision 4) : vérifie, journalise et annonce une opération de groupe signée, pour les
 * handlers de groupe et dans leur transaction, sous le verrou de la conversation. L'opération est reconstruite depuis
 * la route (type, cibles, nom) et la session (acteur) : la signature ne se vérifie que si le client a signé exactement
 * cette action.
 */
@ApplicationService
public class GroupOps {

    /** Comme {@code messageId} (MSG-25) : 5 minutes d'écart au plus avec l'horloge du serveur. */
    static final Duration CLOCK_TOLERANCE = Duration.ofMinutes(5);

    private final GroupOpRepository journal;
    private final ActorCertificatePort certificates;
    private final GroupOpNotificationPort notifications;
    private final Clock clock;

    public GroupOps(
            GroupOpRepository journal,
            ActorCertificatePort certificates,
            GroupOpNotificationPort notifications,
            Clock clock) {
        this.journal = journal;
        this.certificates = certificates;
        this.notifications = notifications;
        this.clock = clock;
    }

    /** Une opération vérifiée, l'état d'avant (vide pour CREATE) et celui d'après. */
    public record Verified(SignedGroupOp signed, Optional<GroupState> before, GroupState after) {}

    /**
     * Les contrôles de GRP-10, dans l'ordre de l'ADR 0051 : forme, date, certificat de l'acteur, signature, puis
     * chaînage et droits (GRP-11, GRP-03). Rien n'est écrit.
     */
    public Verified verify(
            ConversationId id,
            UserId actor,
            GroupOpType type,
            List<UserId> targets,
            String name,
            GroupOpSignature signature) {
        GroupOp op;
        try {
            op = new GroupOp(
                    id,
                    signature.seq(),
                    signature.prevHash(),
                    actor,
                    signature.actorCertSerial(),
                    type,
                    targets,
                    name,
                    signature.at());
        } catch (IllegalArgumentException malformed) {
            throw new ConversationException.InvalidOp();
        }
        Instant now = clock.instant();
        if (Duration.between(op.at(), now).abs().compareTo(CLOCK_TOLERANCE) > 0) {
            throw new ConversationException.InvalidOp();
        }
        byte[] serial = op.actorCertSerial();
        byte[] ik = certificates
                .identityKey(actor, serial, op.at())
                .orElseThrow(() -> certificates.revoked(actor, serial)
                        ? new ConversationException.CertificateRevoked()
                        : new ConversationException.KeyNotFound());
        if (!Ed25519.verify(ik, op.encode(), signature.signature())) {
            throw new ConversationException.InvalidSignature();
        }
        SignedGroupOp signed;
        try {
            signed = new SignedGroupOp(op, signature.signature());
        } catch (IllegalArgumentException malformed) {
            throw new ConversationException.InvalidSignature();
        }
        List<SignedGroupOp> chain = journal.chain(id);
        if (chain.isEmpty()) {
            if (type != GroupOpType.CREATE) {
                throw new ConversationException.StaleGroupState(); // ADR 0051, décision 7 : aucun groupe sans CREATE
            }
            return new Verified(signed, Optional.empty(), GroupJournal.create(op));
        }
        if (type == GroupOpType.CREATE) {
            throw new ConversationException.StaleGroupState(); // ADR 0051, décision 1 : identifiant déjà pris
        }
        GroupState before =
                GroupJournal.replay(chain.stream().map(SignedGroupOp::op).toList());
        return new Verified(signed, Optional.of(before), GroupJournal.apply(before, op));
    }

    /** GRP-11 : journalise l'opération ; son {@code seq} déjà pris donne {@code STALE_GROUP_STATE}. */
    public void record(Verified verified) {
        if (!journal.keep(verified.signed())) {
            throw new ConversationException.StaleGroupState();
        }
    }

    /** ADR 0051 (décision 5) : {@code group.op} aux membres d'avant et d'après, partant ou retiré compris. */
    public void announce(Verified verified) {
        Set<UserId> audience = new HashSet<>(verified.after().arrivals().keySet());
        verified.before().ifPresent(before -> audience.addAll(before.arrivals().keySet()));
        notifications.announce(audience, verified.signed());
    }
}
