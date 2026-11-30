package fr.vlegall.seal.messaging.application.port.in;

import java.time.Instant;

/**
 * MSG-21, MSG-25 : lecture stricte d'une enveloppe, à l'heure {@code now} du serveur ; un écart lève l'erreur
 * {@code VALIDATION_FAILED}. Demandée par {@code conversations}, qui orchestre l'envoi (ADR 0043, point 2).
 */
public interface EnvelopeQuery {

    /** {@code envelopeJson} : un objet JSON, lu strictement (clés en double et jetons en trop refusés). */
    EnvelopeHeader read(String envelopeJson, Instant now);
}
