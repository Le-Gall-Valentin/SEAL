package fr.vlegall.seal.conversations.infrastructure.web.dto;

import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.conversations.domain.model.GroupOp;
import fr.vlegall.seal.conversations.domain.model.SignedGroupOp;
import java.time.Instant;
import java.util.List;

/**
 * GRP-10, GRP-12 (ADR 0051, décision 5) : une opération du journal, rendue par {@code GET /{id}/ops} et par la trame
 * {@code group.op} ; octets en base64url, date en ISO 8601, cibles dans l'ordre signé.
 */
public record GroupOpView(
        String conversationId,
        long seq,
        String actorId,
        int type,
        String prevHash,
        String actorCertSerial,
        List<String> targets,
        String name,
        Instant at,
        String signature) {

    public GroupOpView {
        targets = List.copyOf(targets);
    }

    public static GroupOpView of(SignedGroupOp signed) {
        GroupOp op = signed.op();
        return new GroupOpView(
                op.conversationId().value().toString(),
                op.seq(),
                op.actor().value().toString(),
                op.type().code(),
                Base64Url.encode(op.prevHash()),
                Base64Url.encode(op.actorCertSerial()),
                op.targets().stream().map(target -> target.value().toString()).toList(),
                op.name(),
                op.at(),
                Base64Url.encode(signed.signature()));
    }
}
