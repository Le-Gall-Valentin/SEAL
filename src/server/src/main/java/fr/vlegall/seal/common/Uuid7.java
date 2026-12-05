package fr.vlegall.seal.common;

import java.time.Instant;
import java.util.UUID;

/** RFC 9562 : date et fraîcheur d'un UUIDv7 tiré par le client (MSG-25, ADR 0051 décision 1). */
public final class Uuid7 {

    private static final int VERSION = 7;

    private Uuid7() {}

    public static boolean isV7(UUID id) {
        return id.version() == VERSION;
    }

    /** Ses 48 premiers bits, en millisecondes Unix. */
    public static Instant mintedAt(UUID id) {
        return Instant.ofEpochMilli(id.getMostSignificantBits() >>> 16);
    }

    /** MSG-25, ADR 0053 (décision 12) : daté selon {@link ClientClock}. */
    public static boolean isFresh(UUID id, Instant now) {
        return ClientClock.isFresh(mintedAt(id), now);
    }
}
