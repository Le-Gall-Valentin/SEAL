package fr.vlegall.seal.mfa.application.port.in;

import fr.vlegall.seal.common.UserId;

/**
 * AUTH-24, AUTH-42, AUTH-43, AUTH-55 : vérifie le second facteur d'un compte au TOTP actif, pour la connexion et le
 * mode sudo. Appelé depuis un autre contexte, la signature ne porte que des types de la JDK et {@link UserId}.
 */
public interface VerifySecondFactorUseCase {

    /**
     * Vrai si {@code code} est un code TOTP valide d'un pas jamais accepté, ou un code de secours inutilisé, qui est
     * alors consommé. Faux sans TOTP actif. AUTH-42 : l'appelant prend d'abord un essai de
     * {@code RateLimit.TOTP_ATTEMPTS_PER_USER}, depuis la couche web et hors transaction (ADR 0013, ADR 0055). Un refus
     * est une connexion échouée au journal (SEC-20).
     */
    boolean verify(UserId user, String code);

    /**
     * AUTH-55, ADR 0055 : comme {@link #verify}, mais pour un code TOTP seulement ; un code de secours est refusé, sans
     * être consommé ({@code reauth}).
     */
    boolean verifyTotp(UserId user, String code);
}
