package fr.vlegall.seal.pki.infrastructure.web.dto;

import fr.vlegall.seal.pki.application.port.in.SignedRevocationList;
import fr.vlegall.seal.pki.domain.model.Crl;
import java.time.Instant;
import java.util.Base64;
import java.util.List;

/**
 * KEY-13 : la liste de révocation en JSON, dates en ISO 8601 et octets en base64url (ADR 0049) ; le client remet les
 * dates en millisecondes pour recalculer les octets signés (PROTOCOL.md, section 9).
 */
public record CrlView(Instant issuedAt, Instant nextUpdate, List<Entry> revoked, String signature) {

    private static final Base64.Encoder BASE64URL = Base64.getUrlEncoder().withoutPadding();

    public record Entry(String serial, Instant revokedAt, int reason) {}

    public CrlView {
        revoked = List.copyOf(revoked);
    }

    @Override
    public List<Entry> revoked() {
        return List.copyOf(revoked);
    }

    public static CrlView of(SignedRevocationList signed) {
        Crl crl = signed.crl();
        return new CrlView(
                crl.issuedAt(),
                crl.nextUpdate(),
                crl.revoked().stream()
                        .map(entry ->
                                new Entry(BASE64URL.encodeToString(entry.serial()), entry.revokedAt(), entry.reason()))
                        .toList(),
                BASE64URL.encodeToString(signed.signature()));
    }
}
