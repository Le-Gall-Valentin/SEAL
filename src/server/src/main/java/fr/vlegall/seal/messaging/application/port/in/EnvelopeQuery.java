package fr.vlegall.seal.messaging.application.port.in;

import java.time.Instant;
import tools.jackson.databind.JsonNode;

/**
 * MSG-21, MSG-25 : lecture stricte d'une enveloppe, à l'heure {@code now} du serveur ; un écart lève l'erreur
 * {@code VALIDATION_FAILED}. Demandée par {@code conversations}, qui orchestre l'envoi (ADR 0043, point 2).
 */
public interface EnvelopeQuery {

    EnvelopeHeader read(JsonNode envelope, Instant now);
}
