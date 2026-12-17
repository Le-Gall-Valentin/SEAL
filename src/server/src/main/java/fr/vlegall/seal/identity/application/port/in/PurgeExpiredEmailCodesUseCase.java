package fr.vlegall.seal.identity.application.port.in;

import fr.vlegall.seal.common.retention.DailyPurge;

/** DATA-06, ADR 0058 (décision 5) : purge quotidienne de {@code email_codes} (codes de vérification et de changement du courriel). */
public interface PurgeExpiredEmailCodesUseCase extends DailyPurge {}
