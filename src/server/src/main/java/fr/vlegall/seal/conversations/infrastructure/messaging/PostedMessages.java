package fr.vlegall.seal.conversations.infrastructure.messaging;

import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.MessageStamp;
import fr.vlegall.seal.conversations.domain.model.MessagesPage;
import fr.vlegall.seal.conversations.domain.model.PostedMessage;
import fr.vlegall.seal.messaging.application.port.in.MessagePage;
import fr.vlegall.seal.messaging.application.port.in.StoredMessage;

/** Traduction des messages du contexte {@code messaging} en types du domaine {@code conversations}. */
final class PostedMessages {

    private PostedMessages() {}

    static PostedMessage posted(StoredMessage stored) {
        return new PostedMessage(
                stored.messageId(),
                new ConversationId(stored.conversationId()),
                stored.serverSeq(),
                stored.serverReceivedAt(),
                stored.envelopeJson(),
                new MessageStamp(stored.senderId(), stored.envelopeHash(), stored.timestampSignature()));
    }

    static MessagesPage page(MessagePage page) {
        return new MessagesPage(
                page.items().stream().map(PostedMessages::posted).toList(), page.next());
    }
}
