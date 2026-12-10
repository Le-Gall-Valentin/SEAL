package fr.vlegall.seal.mfa.infrastructure.web.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Corps de {@code enable} et {@code disable} (AUTH-44) : code TOTP, ou de secours pour {@code disable}, avec tirets ou
 * espaces. {@link #toString()} ne révèle pas le code (SEC-21).
 */
public record TotpCodeRequest(@NotNull @Size(max = 64) String code) {

    @Override
    public String toString() {
        return "TotpCodeRequest[code=***]";
    }
}
