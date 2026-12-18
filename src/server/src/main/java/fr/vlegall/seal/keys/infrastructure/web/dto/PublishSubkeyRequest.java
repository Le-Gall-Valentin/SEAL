package fr.vlegall.seal.keys.infrastructure.web.dto;

import fr.vlegall.seal.common.web.Base64UrlBytes;
import fr.vlegall.seal.keys.domain.model.SubkeyKem;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.Instant;

/**
 * Corps de {@code POST /api/v1/keys/subkeys} (KEY-05, PROTOCOL.md section 4.4). Pas de {@code userId} : la liaison
 * est vérifiée pour le compte de la session. Dates en ISO 8601, à la milliseconde, comme dans la structure signée.
 */
public record PublishSubkeyRequest(
        @NotNull @Base64UrlBytes(min = 16, max = 16) String certSerial,
        @NotNull @Base64UrlBytes(min = 16, max = 16) String ekId,
        // ADR 0025, point 7 ; MSG-50, ADR 0060 : X25519 ou X-Wing, la taille de la clé suit le mécanisme.
        @NotNull @Pattern(regexp = SubkeyKem.NAME_PATTERN) String kem,

        @NotNull @Base64UrlBytes(min = SubkeyKem.MIN_PUBLIC_KEY_BYTES, max = SubkeyKem.MAX_PUBLIC_KEY_BYTES)
        String ekPublic,

        @NotNull Instant createdAt,
        @NotNull Instant expiresAt,
        @NotNull @Base64UrlBytes(min = 64, max = 64) String signature) {}
