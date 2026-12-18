package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.ConversationMembershipQuery;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.GroupJournal;
import fr.vlegall.seal.conversations.domain.model.GroupOp;
import fr.vlegall.seal.conversations.domain.model.SignedGroupOp;
import fr.vlegall.seal.conversations.domain.port.out.ConversationRepository;
import fr.vlegall.seal.conversations.domain.port.out.GroupOpRepository;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.OptionalLong;
import java.util.Set;
import java.util.UUID;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class ConversationMembershipHandler implements ConversationMembershipQuery {

    private final ConversationRepository conversations;
    private final GroupOpRepository journal;

    public ConversationMembershipHandler(ConversationRepository conversations, GroupOpRepository journal) {
        this.conversations = conversations;
        this.journal = journal;
    }

    /** API-02 : membres actifs d'un même groupe ; ni un ancien membre ni une directe ne comptent (ADR 0039, point 7). */
    @Override
    @Transactional(readOnly = true)
    public boolean shareGroup(UserId a, UserId b) {
        return !a.equals(b) && conversations.shareActiveGroup(a, b);
    }

    /**
     * ADR 0046 (point 5), ADR 0061 (décisions 2 et 15) : un ancien membre et une directe comptent ; l'appelant parti ne
     * voit que sa dernière appartenance, et un certificat émis avant son départ.
     */
    @Override
    @Transactional(readOnly = true)
    public boolean everShared(UserId caller, UserId owner, Instant issuedAt) {
        return !caller.equals(owner) && conversations.everShared(caller, owner, issuedAt);
    }

    /**
     * ADR 0052 (décision 1), ADR 0053 (décision 6) : une opération de {@code actor}, signée sous {@code serial}, que
     * {@code caller} lit dans le journal d'un groupe.
     */
    @Override
    @Transactional(readOnly = true)
    public boolean readsActorCertificate(UserId caller, UserId actor, byte[] serial) {
        return journal.actedIn(actor, caller).stream().anyMatch(group -> {
            List<GroupOp> chain =
                    journal.chain(group).stream().map(SignedGroupOp::op).toList();
            OptionalLong upTo = GroupJournal.readableUpTo(caller, chain);
            return upTo.isPresent()
                    && chain.stream()
                            .anyMatch(op -> op.actor().equals(actor)
                                    && Arrays.equals(op.actorCertSerial(), serial)
                                    && op.seq() <= upTo.getAsLong());
        });
    }

    @Override
    @Transactional(readOnly = true)
    public Set<UserId> contactsOf(UserId user) {
        return conversations.contactsOf(user);
    }

    @Override
    @Transactional(readOnly = true)
    public boolean activeInGroup(UserId user) {
        return conversations.activeInGroup(user);
    }

    /** CNV-07, ADR 0056 (décision 24) : la même appartenance que l'envoi ({@code findForMember}). */
    @Override
    @Transactional(readOnly = true)
    public boolean activeMember(UserId user, UUID conversationId) {
        return conversations
                .findForMember(new ConversationId(conversationId), user)
                .isPresent();
    }
}
