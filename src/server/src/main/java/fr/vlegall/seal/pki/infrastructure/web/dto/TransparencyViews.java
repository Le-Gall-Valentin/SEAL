package fr.vlegall.seal.pki.infrastructure.web.dto;

import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.pki.application.port.in.TransparencyQuery;
import java.time.Instant;
import java.util.List;

/**
 * KEY-15, PROTOCOL.md section 13 : le journal de transparence en JSON, octets en base64url et date en ISO 8601 ; le
 * client remet la date en millisecondes pour recalculer les octets signés de la tête.
 */
public final class TransparencyViews {

    private TransparencyViews() {}

    /** {@code GET /pki/log/sth}. */
    public record SthView(long treeSize, String rootHash, Instant timestamp, String signature) {
        public static SthView of(TransparencyQuery.SignedHead signed) {
            return new SthView(
                    signed.head().treeSize(),
                    Base64Url.encode(signed.head().rootHash()),
                    signed.head().timestamp(),
                    Base64Url.encode(signed.signature()));
        }
    }

    /** {@code GET /pki/log/inclusion}. */
    public record InclusionView(long leafIndex, long treeSize, List<String> path) {
        public InclusionView {
            path = List.copyOf(path);
        }

        public static InclusionView of(TransparencyQuery.Inclusion inclusion) {
            return new InclusionView(
                    inclusion.leafIndex(),
                    inclusion.treeSize(),
                    inclusion.path().stream().map(Base64Url::encode).toList());
        }
    }

    /** {@code GET /pki/log/consistency}. */
    public record ConsistencyView(List<String> proof) {
        public ConsistencyView {
            proof = List.copyOf(proof);
        }

        public static ConsistencyView of(List<byte[]> proof) {
            return new ConsistencyView(proof.stream().map(Base64Url::encode).toList());
        }
    }
}
