package fr.vlegall.seal.authentication.domain.port.out;

/** AUTH-55 : mode sudo de la session de la requête en cours (ADR 0034). */
public interface SudoModePort {

    /** Lève {@code REAUTH_REQUIRED} (403) hors du mode sudo. */
    void require();
}
