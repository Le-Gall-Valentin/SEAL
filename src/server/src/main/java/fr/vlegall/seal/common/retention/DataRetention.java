package fr.vlegall.seal.common.retention;

import java.time.Duration;

/** DATA-06 : durées de conservation (CDC, section 13 ; ADR 0058, décisions 4 et 5). */
public final class DataRetention {

    /** Un code, un lien ou un défi expiré est gardé 24 heures avant sa purge (ADR 0058, décision 5). */
    public static final Duration EXPIRED_CODES_GRACE = Duration.ofHours(24);

    /** Le journal de sécurité est conservé 90 jours (DATA-06) ; la base refuse de purger plus récent (V17). */
    public static final Duration SECURITY_EVENTS = Duration.ofDays(90);

    private DataRetention() {}
}
