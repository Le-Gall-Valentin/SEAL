package fr.vlegall.seal.mfa.infrastructure.web.dto;

import java.util.List;

/** Réponse de {@code enable} et {@code recovery-codes} (AUTH-43) : les 10 codes, montrés une seule fois. */
public record RecoveryCodesResponse(List<String> recoveryCodes) {

    public RecoveryCodesResponse {
        recoveryCodes = List.copyOf(recoveryCodes);
    }

    @Override
    public String toString() {
        return "RecoveryCodesResponse[***]";
    }
}
