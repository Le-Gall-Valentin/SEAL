package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.SendMessageUseCase;
import fr.vlegall.seal.conversations.domain.model.Conversation;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationType;
import fr.vlegall.seal.conversations.domain.model.OutgoingMessage;
import fr.vlegall.seal.conversations.domain.model.PostedMessage;
import fr.vlegall.seal.conversations.domain.port.out.ConversationRepository;
import fr.vlegall.seal.conversations.domain.port.out.EnvelopePort;
import fr.vlegall.seal.conversations.domain.port.out.FriendshipPort;
import fr.vlegall.seal.conversations.domain.port.out.MessageArchivePort;
import fr.vlegall.seal.conversations.domain.port.out.MessageNotificationPort;
import java.time.Clock;
import java.util.Set;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class SendMessageHandler implements SendMessageUseCase {

    private final ConversationRepository conversations;
    private final EnvelopePort envelopes;
    private final FriendshipPort friendships;
    private final MessageArchivePort archive;
    private final MessageNotificationPort notifications;
    private final Clock clock;

    public SendMessageHandler(
            ConversationRepository conversations,
            EnvelopePort envelopes,
            FriendshipPort friendships,
            MessageArchivePort archive,
            MessageNotificationPort notifications,
            Clock clock) {
        this.conversations = conversations;
        this.envelopes = envelopes;
        this.friendships = friendships;
        this.archive = archive;
        this.notifications = notifications;
        this.clock = clock;
    }

    /**
     * Ordre fixe, échec fermé (ADR 0046) : lecture de l'enveloppe, émetteur, appartenance sous verrou, amitié en directe, destinataires, puis
     * allocation du {@code serverSeq} et stockage dans la même transaction (DATA-02). Le verrou de la conversation
     * sérialise ses envois : {@code serverSeq} sans trou, {@code senderSeq} comparé au dernier sans course.
     */
    @Override
    @Transactional
    public PostedMessage send(UserId sender, String envelopeJson, long senderSeq) {
        // MSG-21, MSG-25 : l'en-tête contrôlé ci-dessous et l'enveloppe stockée viennent du même texte.
        OutgoingMessage message = envelopes.read(envelopeJson, senderSeq, clock.instant());
        if (!message.sender().equals(sender)) {
            throw new ConversationException.Forbidden(); // MSG-20
        }
        Conversation conversation = conversations
                .lockForMember(message.conversationId(), sender)
                .orElseThrow(ConversationException.NotFound::new); // MSG-22, CNV-06
        Set<UserId> members = conversation.memberIds();
        if (conversation.type() == ConversationType.DIRECT
                && !friendships.areAllFriends(
                        sender,
                        members.stream()
                                .filter(member -> !member.equals(sender))
                                .toList())) {
            throw new ConversationException.NotFriends(); // CNV-02
        }
        if (!message.recipients().equals(members)) {
            throw new ConversationException.RecipientsMismatch(); // MSG-23
        }
        long serverSeq = conversations.allocateServerSeq(conversation.id());
        // Relue sous le verrou : serverReceivedAt croît avec serverSeq, et les clés se jugent à cette date (MSG-24).
        PostedMessage posted = archive.store(message, serverSeq, clock.instant());
        notifications.posted(posted, members); // MSG-27 : après la validation de la transaction
        return posted;
    }
}
