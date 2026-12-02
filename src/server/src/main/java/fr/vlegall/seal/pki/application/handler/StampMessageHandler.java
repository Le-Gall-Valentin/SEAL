package fr.vlegall.seal.pki.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.pki.application.port.in.SignedTimestamp;
import fr.vlegall.seal.pki.application.port.in.StampMessageUseCase;
import fr.vlegall.seal.pki.domain.model.TimestampToken;
import fr.vlegall.seal.pki.domain.port.out.AuthoritySigner;
import java.time.Instant;
import java.util.UUID;

@ApplicationService
public class StampMessageHandler implements StampMessageUseCase {

    private final AuthoritySigner signer;

    public StampMessageHandler(AuthoritySigner signer) {
        this.signer = signer;
    }

    /** Sans transaction propre : la signature ne lit ni n'écrit rien, l'appelant stocke le jeton. */
    @Override
    public SignedTimestamp stamp(
            UUID messageId,
            UUID conversationId,
            UUID senderId,
            byte[] envelopeHash,
            Instant serverReceivedAt,
            long serverSeq) {
        byte[] token = new TimestampToken(
                        messageId, conversationId, senderId, envelopeHash, serverReceivedAt, serverSeq)
                .encode();
        return new Signed(token, signer.sign(token));
    }

    private record Signed(byte[] token, byte[] signature) implements SignedTimestamp {

        @Override
        public byte[] token() {
            return token.clone();
        }

        @Override
        public byte[] signature() {
            return signature.clone();
        }
    }
}
