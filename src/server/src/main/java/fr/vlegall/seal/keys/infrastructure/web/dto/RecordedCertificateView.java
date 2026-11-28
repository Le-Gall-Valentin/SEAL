package fr.vlegall.seal.keys.infrastructure.web.dto;

import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.keys.domain.model.IdentityCertificate;
import fr.vlegall.seal.keys.domain.model.RecordedIdentity;
import java.time.Instant;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 14.3, ADR 0043 (point 10) : certificat rendu par {@code GET /api/v1/keys/certificates/{serial}}, avec les champs de
 * {@link CertificateView} et {@code revokedAt}, ou {@code null} : le client juge la révocation à {@code
 * serverReceivedAt} (7.7, étape 6).
 */
public record RecordedCertificateView(
        String serial,
        String issuerKeyId,
        UUID subjectId,
        String username,
        String ikPublic,
        Instant notBefore,
        Instant notAfter,
        int usage,
        String signature,
        @Nullable Instant revokedAt) {

    public static RecordedCertificateView of(RecordedIdentity recorded) {
        IdentityCertificate certificate = recorded.certificate();
        return new RecordedCertificateView(
                Base64Url.encode(certificate.serial()),
                Base64Url.encode(certificate.issuerKeyId()),
                certificate.subject().value(),
                certificate.username(),
                Base64Url.encode(certificate.ikPublic()),
                certificate.notBefore(),
                certificate.notAfter(),
                certificate.usage(),
                Base64Url.encode(certificate.signature()),
                recorded.revokedAt().orElse(null));
    }
}
