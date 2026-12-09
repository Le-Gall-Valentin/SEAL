package fr.vlegall.seal.mfa.infrastructure.web.dto;

/** Réponse de {@code setup} (AUTH-40) : secret base32 et URI {@code otpauth://}. */
public record TotpSetupResponse(String secret, String uri) {

    @Override
    public String toString() {
        return "TotpSetupResponse[***]";
    }
}
