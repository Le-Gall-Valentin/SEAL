package fr.vlegall.seal.common.retention;

import java.time.Instant;

/**
 * DATA-06, ADR 0058 (décisions 4 à 6) : une purge quotidienne. Chaque contexte en déclare une par table qu'il purge,
 * dans son {@code application/port/in} ; {@link DailyPurgeScheduler} les appelle toutes, sans dépendre d'aucun contexte.
 */
public interface DailyPurge {

    /** Nom de la table purgée, pour le journal de l'application. */
    String name();

    /** Purge ce qui a fait son temps à {@code now} ; rend le nombre de lignes supprimées. */
    long purge(Instant now);
}
