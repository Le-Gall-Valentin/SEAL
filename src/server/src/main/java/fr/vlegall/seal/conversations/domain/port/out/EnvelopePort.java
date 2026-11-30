package fr.vlegall.seal.conversations.domain.port.out;

import fr.vlegall.seal.conversations.domain.model.OutgoingMessage;
import java.time.Instant;

/**
 * MSG-21, MSG-25 : lecture stricte d'une enveloppe par le contexte {@code messaging} (ADR 0043, point 2). Le message
 * rendu porte les champs lus de {@code envelopeJson} lui-même, que l'envoi contrôle puis stocke : une seule source.
 */
public interface EnvelopePort {

    OutgoingMessage read(String envelopeJson, long senderSeq, Instant now);
}
