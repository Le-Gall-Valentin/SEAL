package fr.vlegall.seal.conversations.infrastructure.web.dto;

import fr.vlegall.seal.conversations.domain.model.ConversationSummary;
import fr.vlegall.seal.conversations.domain.model.GroupName;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * CNV-04, ADR 0039 (point 6), ADR 0046 : vue d'une conversation. {@code lastEnvelope} est le dernier message visible
 * du lecteur, ou {@code null} ; le client déchiffre l'aperçu, le serveur ne le peut pas. {@code memberships} donne les
 * périodes d'appartenance, anciens membres compris (7.7, étape 8). {@code left} marque un groupe quitté, servi tel
 * qu'au départ du lecteur (CNV-07, ADR 0056, décision 22).
 */
public record ConversationView(
        UUID id,
        String type,
        @Nullable String name,
        List<MemberView> members,
        Instant createdAt,
        long lastServerSeq,
        long unreadCount,
        @Nullable Long lastSenderSeq,
        @Nullable MessageView lastEnvelope,
        List<MembershipView> memberships,
        boolean left) {

    public ConversationView {
        members = List.copyOf(members);
        memberships = List.copyOf(memberships);
    }

    public static ConversationView of(ConversationSummary conversation) {
        return new ConversationView(
                conversation.id().value(),
                conversation.type().name(),
                conversation.name().map(GroupName::value).orElse(null),
                conversation.members().stream().map(MemberView::of).toList(),
                conversation.createdAt(),
                conversation.lastServerSeq(),
                conversation.activity().unreadCount(),
                conversation.activity().lastSenderSeq().isPresent()
                        ? conversation.activity().lastSenderSeq().getAsLong()
                        : null,
                conversation.activity().last().map(MessageView::of).orElse(null),
                conversation.memberships().stream().map(MembershipView::of).toList(),
                conversation.left());
    }
}
