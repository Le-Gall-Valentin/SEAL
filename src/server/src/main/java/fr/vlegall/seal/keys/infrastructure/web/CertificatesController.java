package fr.vlegall.seal.keys.infrastructure.web;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.keys.application.port.in.CertificateQuery;
import fr.vlegall.seal.keys.infrastructure.web.dto.RecordedCertificateView;
import fr.vlegall.seal.security.web.CurrentUser;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * 14.3, ADR 0043 (point 10), ADR 0046 (point 5) : un certificat par son numéro de série, réservé à la session complète
 * dans {@code SecurityConfig}. Tout certificat que l'appelant ne peut pas lire rend le même 404 {@code KEY_NOT_FOUND}
 * qu'un numéro inconnu (A01).
 */
@RestController
public class CertificatesController {

    /** PROTOCOL.md 4.2 : numéro de série de 16 octets. */
    private static final int SERIAL_BYTES = 16;

    private final CertificateQuery certificates;

    public CertificatesController(CertificateQuery certificates) {
        this.certificates = certificates;
    }

    @GetMapping("/api/v1/keys/certificates/{serial}")
    public RecordedCertificateView certificate(@CurrentUser UserId caller, @PathVariable String serial) {
        byte[] decoded = Base64Url.parse(serial)
                .filter(bytes -> bytes.length == SERIAL_BYTES)
                .orElseThrow(() -> new SealException(ErrorCode.VALIDATION_FAILED, "serial"));
        return certificates
                .bySerial(caller, decoded)
                .map(RecordedCertificateView::of)
                .orElseThrow(() -> new SealException(ErrorCode.KEY_NOT_FOUND));
    }
}
