package fr.vlegall.seal.authentication.application.port.in;

import fr.vlegall.seal.common.retention.DailyPurge;

/** DATA-06, ADR 0058 (décision 5) : purge quotidienne de {@code password_reset_tokens} (liens de réinitialisation du mot de passe). */
public interface PurgeExpiredResetTokensUseCase extends DailyPurge {}
