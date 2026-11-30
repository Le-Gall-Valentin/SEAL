package fr.vlegall.seal.messaging.application.port.in;

import java.time.Instant;

/**
 * MSG-24, MSG-25, MSG-27 : contrôle les clés de l'enveloppe, refuse un rejeu ({@code messageId} ou {@code senderSeq},
 * ADR 0046, point 3), puis stocke le message sous le {@code serverSeq} que l'orchestrateur a alloué (DATA-02), dans
 * sa transaction. Un refus lève une erreur de la section 14.6 et ne stocke rien.
 */
public interface StoreMessageUseCase {

    StoredMessage store(String envelopeJson, long senderSeq, long serverSeq, Instant at);
}
