package fr.vlegall.seal.conversations.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import java.util.Set;

/** CNV-09 : annonce éphémère, ni stockée ni signée, que {@code typist} écrit dans {@code conversation}. */
@FunctionalInterface
public interface TypingNotificationPort {

    void typing(ConversationId conversation, UserId typist, Set<UserId> recipients);
}
