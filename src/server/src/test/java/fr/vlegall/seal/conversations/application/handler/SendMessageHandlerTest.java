package fr.vlegall.seal.conversations.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.MessageStamp;
import fr.vlegall.seal.conversations.domain.model.OutgoingMessage;
import fr.vlegall.seal.conversations.domain.model.PostedMessage;
import fr.vlegall.seal.conversations.domain.port.out.MessageArchivePort;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SendMessageHandlerTest {

    private final InMemoryConversations store = new InMemoryConversations();
    private final List<PostedMessage> archived = new ArrayList<>();
    private final List<Set<UserId>> relayed = new ArrayList<>();
    private SealException archiveRefusal;

    private final MessageArchivePort archive = (message, serverSeq, at) -> {
        if (archiveRefusal != null) {
            throw archiveRefusal;
        }
        PostedMessage posted = new PostedMessage(
                message.messageId(),
                message.conversationId(),
                serverSeq,
                at,
                message.envelopeJson(),
                new MessageStamp(message.sender().value(), new byte[32], new byte[64]));
        archived.add(posted);
        return posted;
    };

    /** Enveloppes lues, par leur JSON : le test fixe directement l'en-tête qu'en tirerait messaging. */
    private final Map<String, OutgoingMessage> envelopes = new HashMap<>();

    private final SendMessageHandler handler = new SendMessageHandler(
            store.repository(),
            (json, senderSeq, now) -> envelopes.get(json),
            store.friendshipPort(),
            archive,
            (message, members) -> relayed.add(Set.copyOf(members)),
            store.clock);

    private final UserId alice = store.person("alice");
    private final UserId bob = store.person("bob");
    private final UserId carol = store.person("carol");

    private ConversationId group() {
        return new CreateGroupHandler(
                        store.repository(),
                        store.activeFriends(),
                        store.summaries(),
                        store.notifications(),
                        store.clock)
                .create(alice, "Ski", Set.of(bob))
                .id();
    }

    private ConversationId direct() {
        store.befriend(alice, bob);
        return new OpenDirectConversationHandler(
                        store.repository(),
                        store.activeFriends(),
                        store.summaries(),
                        store.notifications(),
                        store.clock)
                .open(alice, bob)
                .conversation()
                .id();
    }

    private static OutgoingMessage message(ConversationId conversation, UserId sender, Set<UserId> recipients) {
        UUID id = UUID.randomUUID();
        return new OutgoingMessage(id, conversation, sender, recipients, 1, "{\"id\":\"" + id + "\"}");
    }

    /** La session {@code user} envoie l'enveloppe dont messaging lirait {@code message}. */
    private PostedMessage send(UserId user, OutgoingMessage message) {
        envelopes.put(message.envelopeJson(), message);
        return handler.send(user, message.envelopeJson(), message.senderSeq());
    }

    @Test
    @DisplayName(
            "MSG-27, DATA-02 : un envoi alloue le serverSeq suivant, stocke et relaie aux membres actifs, émetteur compris")
    void msg27SendsAllocatesAndRelays() {
        store.befriend(alice, bob);
        ConversationId group = group();

        PostedMessage first = send(alice, message(group, alice, Set.of(alice, bob)));
        PostedMessage second = send(bob, message(group, bob, Set.of(alice, bob)));

        assertThat(first.serverSeq()).isEqualTo(1);
        assertThat(second.serverSeq()).isEqualTo(2);
        assertThat(first.serverReceivedAt()).isEqualTo(InMemoryConversations.NOW);
        assertThat(archived).hasSize(2);
        assertThat(relayed).containsExactly(Set.of(alice, bob), Set.of(alice, bob));
    }

    @Test
    @DisplayName("MSG-20 : un senderId autre que le compte de la session est refusé en FORBIDDEN, sans rien stocker")
    void msg20SenderMustBeTheSession() {
        store.befriend(alice, bob);
        ConversationId group = group();

        assertThatThrownBy(() -> send(bob, message(group, alice, Set.of(alice, bob))))
                .isInstanceOf(ConversationException.Forbidden.class);
        assertThat(archived).isEmpty();
    }

    @Test
    @DisplayName("CNV-06 : conversation inconnue, ou dont l'émetteur n'est pas membre actif : NOT_FOUND")
    void cnv06NonMemberGetsNotFound() {
        store.befriend(alice, bob);
        ConversationId group = group();

        assertThatThrownBy(() -> send(carol, message(group, carol, Set.of(alice, bob, carol))))
                .isInstanceOf(ConversationException.NotFound.class);
        assertThatThrownBy(() -> send(alice, message(new ConversationId(UUID.randomUUID()), alice, Set.of(alice))))
                .isInstanceOf(ConversationException.NotFound.class);
        assertThat(archived).isEmpty();
    }

    @Test
    @DisplayName("CNV-02 : en directe, un ancien ami ne peut plus envoyer (NOT_FRIENDS) ; rien n'est alloué")
    void cnv02DirectRequiresFriendship() {
        ConversationId direct = direct();
        store.unfriend(alice, bob);

        assertThatThrownBy(() -> send(alice, message(direct, alice, Set.of(alice, bob))))
                .isInstanceOf(ConversationException.NotFriends.class);
        assertThat(store.byId.get(direct).lastServerSeq()).isZero();
    }

    @Test
    @DisplayName("MSG-23 : des destinataires en plus ou en moins que les membres actifs : RECIPIENTS_MISMATCH")
    void msg23RecipientsMustMatch() {
        store.befriend(alice, bob);
        ConversationId group = group();

        assertThatThrownBy(() -> send(alice, message(group, alice, Set.of(alice))))
                .isInstanceOf(ConversationException.RecipientsMismatch.class);
        assertThatThrownBy(() -> send(alice, message(group, alice, Set.of(alice, bob, carol))))
                .isInstanceOf(ConversationException.RecipientsMismatch.class)
                .extracting(e -> ((SealException) e).code())
                .isEqualTo(ErrorCode.RECIPIENTS_MISMATCH);
        assertThat(store.byId.get(group).lastServerSeq()).isZero();
    }

    @Test
    @DisplayName("MSG-24 : un refus du stockage remonte tel quel et rien n'est relayé")
    void msg24ArchiveRefusalRelaysNothing() {
        store.befriend(alice, bob);
        ConversationId group = group();
        archiveRefusal = new SealException(ErrorCode.KEY_NOT_FOUND);

        assertThatThrownBy(() -> send(alice, message(group, alice, Set.of(alice, bob))))
                .isSameAs(archiveRefusal);
        assertThat(relayed).isEmpty();
    }
}
