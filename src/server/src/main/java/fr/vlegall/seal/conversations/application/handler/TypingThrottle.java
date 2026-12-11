package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * CNV-09, CDC 12.2, ADR 0056 (décision 7) : au plus une trame {@code typing} par 3 secondes, par compte et par
 * conversation. Les fenêtres échues sont oubliées au plus tard 3 secondes après : la mémoire reste bornée par les auteurs
 * récents, eux-mêmes bornés par la limite de trames de chaque connexion (TRN-13). La fenêtre est fixée par le CDC : une
 * constante, comme les limites de {@code RateLimit}, et non un réglage.
 */
final class TypingThrottle {

    static final Duration WINDOW = Duration.ofSeconds(3);

    private record Key(UserId typist, ConversationId conversation) {}

    private final Map<Key, Instant> opened = new ConcurrentHashMap<>();
    private final Clock clock;
    private volatile Instant purgedAt;

    TypingThrottle(Clock clock) {
        this.clock = clock;
        this.purgedAt = clock.instant();
    }

    /** Vrai si la trame ouvre une fenêtre ; faux si une fenêtre de ce compte et de cette conversation court encore. */
    boolean allow(UserId typist, ConversationId conversation) {
        Instant now = clock.instant();
        forgetExpired(now);
        boolean[] allowed = {false};
        opened.compute(new Key(typist, conversation), (key, since) -> {
            if (since != null && now.isBefore(since.plus(WINDOW))) {
                return since;
            }
            allowed[0] = true;
            return now;
        });
        return allowed[0];
    }

    /** Fenêtres gardées en mémoire, échues comprises jusqu'au prochain oubli. */
    int size() {
        return opened.size();
    }

    private void forgetExpired(Instant now) {
        if (now.isBefore(purgedAt.plus(WINDOW))) {
            return;
        }
        purgedAt = now;
        opened.values().removeIf(since -> !now.isBefore(since.plus(WINDOW)));
    }
}
