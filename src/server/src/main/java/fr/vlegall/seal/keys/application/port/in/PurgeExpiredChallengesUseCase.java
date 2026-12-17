package fr.vlegall.seal.keys.application.port.in;

import fr.vlegall.seal.common.retention.DailyPurge;

/** DATA-06, ADR 0058 (décision 5) : purge quotidienne de {@code key_challenges} (défis de preuve de possession). */
public interface PurgeExpiredChallengesUseCase extends DailyPurge {}
