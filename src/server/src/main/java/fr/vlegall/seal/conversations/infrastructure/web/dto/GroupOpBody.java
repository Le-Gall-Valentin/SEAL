package fr.vlegall.seal.conversations.infrastructure.web.dto;

import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.common.web.Base64UrlBytes;
import fr.vlegall.seal.conversations.domain.model.GroupOp;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;
import fr.vlegall.seal.conversations.domain.model.SignedGroupOp;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;

/**
 * GRP-10, ADR 0051 (décision 2) : {@code op}, la part de l'opération de groupe que le client transmet ; type,
 * conversation, acteur, cibles et nom se déduisent de la route et de la session.
 */
public record GroupOpBody(
        @NotNull @Min(1) Long seq,

        @NotNull @Base64UrlBytes(min = GroupOp.HASH_BYTES, max = GroupOp.HASH_BYTES)
        String prevHash,

        @NotNull @Base64UrlBytes(min = 16, max = 16) String actorCertSerial,
        @NotNull Instant at,

        @NotNull @Base64UrlBytes(min = SignedGroupOp.SIGNATURE_BYTES, max = SignedGroupOp.SIGNATURE_BYTES)
        String signature) {

    public GroupOpSignature toSignature() {
        return new GroupOpSignature(
                seq, Base64Url.decode(prevHash), Base64Url.decode(actorCertSerial), at, Base64Url.decode(signature));
    }
}
