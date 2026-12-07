package fr.vlegall.seal.keys.infrastructure.web.dto;

import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.keys.domain.model.SavedVault;
import fr.vlegall.seal.keys.domain.model.Vault;
import java.time.Instant;

/**
 * Réponse de {@code GET /api/v1/keys/vault} : les champs du {@code PUT}, octets en base64url, et la date de la clé de
 * récupération (KEY-35, ADR 0054 décision 3).
 */
public record VaultView(
        long vaultVersion,
        String salt,
        String nonceK,
        String wrappedVdk,
        String nonceB,
        String blob,
        Instant recoveryKeyCreatedAt) {

    public static VaultView of(SavedVault saved) {
        Vault vault = saved.vault();
        return new VaultView(
                vault.version(),
                Base64Url.encode(vault.salt()),
                Base64Url.encode(vault.nonceK()),
                Base64Url.encode(vault.wrappedVdk()),
                Base64Url.encode(vault.nonceB()),
                Base64Url.encode(vault.blob()),
                saved.recoveryKeyCreatedAt());
    }

    @Override
    public String toString() {
        return "VaultView[vaultVersion=" + vaultVersion + ", blob=***]";
    }
}
