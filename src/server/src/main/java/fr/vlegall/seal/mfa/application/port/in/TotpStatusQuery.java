package fr.vlegall.seal.mfa.application.port.in;

import fr.vlegall.seal.common.UserId;

/**
 * AUTH-24, ADR 0055 : le compte a-t-il un TOTP actif ? Lu à chaque requête par {@code security} et rendu par
 * {@code GET /me} ({@code totpEnabled}). Appelé depuis un autre contexte, la signature ne porte que {@link UserId}.
 */
public interface TotpStatusQuery {

    boolean totpEnabled(UserId user);
}
