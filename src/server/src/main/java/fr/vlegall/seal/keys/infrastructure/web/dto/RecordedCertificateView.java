package fr.vlegall.seal.keys.infrastructure.web.dto;

import com.fasterxml.jackson.annotation.JsonUnwrapped;
import fr.vlegall.seal.keys.domain.model.RecordedIdentity;
import java.time.Instant;
import org.jspecify.annotations.Nullable;

/**
 * 14.3, ADR 0043 (point 10) : certificat rendu par {@code GET /api/v1/keys/certificates/{serial}} : les champs de
 * {@link CertificateView}, à plat, et {@code revokedAt}, ou {@code null} ; le client juge la révocation à {@code
 * serverReceivedAt} (7.7, étape 6).
 */
public record RecordedCertificateView(
        @JsonUnwrapped CertificateView certificate,
        @Nullable Instant revokedAt) {

    public static RecordedCertificateView of(RecordedIdentity recorded) {
        return new RecordedCertificateView(
                CertificateView.of(recorded.certificate()), recorded.revokedAt().orElse(null));
    }
}
