package fr.vlegall.seal.common;

import java.time.Duration;
import java.time.Instant;

/**
 * MSG-25, ADR 0053 (décision 12) : l'horloge d'un client, telle qu'il la signe (identifiant UUIDv7 d'un message ou d'un
 * groupe, date d'une opération de groupe ou d'un accusé), doit tomber strictement à moins de 5 minutes de celle du
 * serveur, avant comme après.
 */
public final class ClientClock {

    public static final Duration TOLERANCE = Duration.ofMinutes(5);

    private ClientClock() {}

    public static boolean isFresh(Instant claimed, Instant now) {
        return claimed.isAfter(now.minus(TOLERANCE)) && claimed.isBefore(now.plus(TOLERANCE));
    }
}
