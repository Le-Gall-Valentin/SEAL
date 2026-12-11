package fr.vlegall.seal.friends.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.domain.model.BlockOutcome;
import fr.vlegall.seal.friends.domain.model.BlockedUser;
import fr.vlegall.seal.friends.domain.model.FriendRequest;
import fr.vlegall.seal.friends.domain.model.Person;
import fr.vlegall.seal.friends.domain.model.UserPair;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** FRD-12, ADR 0056 (décision 6) : bloquer, débloquer, lister ; ordre des verrous et annonces. */
class BlockHandlersTest {

    private final InMemoryFriends friends = new InMemoryFriends();
    private final Person me = friends.person("moi");
    private final Person other = friends.person("autre");
    private final BlockUserHandler handler = new BlockUserHandler(
            friends.directory(),
            friends.blocks(),
            friends.friendships(),
            friends.requests(),
            friends.events(),
            friends.notifications(),
            InMemoryFriends.CLOCK);

    private String relation(Person one, Person two) {
        return "relation:" + one.user().value() + ":" + two.user().value();
    }

    private String relationFor(Person recipient, Person about) {
        return "relationFor:" + recipient.user().value() + ":" + about.user().value();
    }

    @Test
    @DisplayName("FRD-12 : soi-même ou un compte inactif : rien n'est écrit, aucun verrou n'est pris")
    void frd12RefusalsWriteNothing() {
        assertThat(handler.block(me.user(), me.user())).isEqualTo(BlockOutcome.SELF);
        assertThat(handler.block(me.user(), new UserId(UUID.randomUUID()))).isEqualTo(BlockOutcome.NOT_FOUND);
        assertThat(friends.blocks).isEmpty();
        assertThat(friends.calls).isEmpty();
        assertThat(friends.notified).isEmpty();
    }

    @Test
    @DisplayName("FRD-12, ADR 0037 : verrou de l'invitation, puis de la paire, avant toute écriture")
    void frd12LocksTheInvitationThenThePairBeforeWriting() {
        friends.pending(other, me);

        assertThat(handler.block(me.user(), other.user())).isEqualTo(BlockOutcome.BLOCKED);

        assertThat(friends.calls).containsSubsequence("lockPending", "lockPair", "block", "forgetPending");
        assertThat(friends.requests).isEmpty();
    }

    @Test
    @DisplayName("FRD-12, FRD-03 : un ami bloqué l'apprend comme un retrait ; l'amitié est effacée et journalisée")
    void frd12BlockedFriendSeesARemoval() {
        friends.friendships.put(UserPair.of(me.user(), other.user()), InMemoryFriends.NOW);

        handler.block(me.user(), other.user());

        assertThat(friends.friendships).isEmpty();
        assertThat(friends.events).hasSize(1);
        assertThat(friends.notified).containsExactly(relation(me, other));
    }

    @Test
    @DisplayName("FRD-12, FRD-03 : l'auteur d'une invitation reçue n'apprend rien, comme pour un refus (ADR 0044)")
    void frd12SenderOfAReceivedInvitationLearnsNothing() {
        friends.pending(other, me);

        handler.block(me.user(), other.user());

        assertThat(friends.notified).containsExactly(relationFor(me, other));
    }

    @Test
    @DisplayName("FRD-12 : le destinataire d'une invitation envoyée la voit retirée, comme pour une révocation")
    void frd12ReceiverOfASentInvitationSeesARevocation() {
        friends.pending(me, other);

        handler.block(me.user(), other.user());

        assertThat(friends.notified).containsExactly(relation(me, other));
    }

    @Test
    @DisplayName("FRD-12, FRD-03 : sans relation, seul l'auteur du blocage est prévenu ; un second blocage ne prévient"
            + " personne")
    void frd12WithoutRelationOnlyTheBlockerIsNotified() {
        handler.block(me.user(), other.user());
        handler.block(me.user(), other.user());

        assertThat(friends.notified).containsExactly(relationFor(me, other));
        assertThat(friends.events).isEmpty();
    }

    @Test
    @DisplayName("FRD-12 : la liste, du plus récent au plus ancien, ne garde que les comptes encore actifs")
    void frd12ListKeepsActiveAccountsNewestFirst() {
        Person third = friends.person("tiers");
        Person gone = friends.person("parti");
        friends.blocks().block(me.user(), other.user(), Instant.parse("2026-12-01T00:00:00Z"));
        friends.blocks().block(me.user(), third.user(), Instant.parse("2026-12-03T00:00:00Z"));
        friends.blocks().block(me.user(), gone.user(), Instant.parse("2026-12-02T00:00:00Z"));
        friends.active.remove(gone.user());

        assertThat(new BlockedUsersHandler(friends.blocks(), friends.directory()).blocked(me.user()))
                .containsExactly(
                        new BlockedUser(third.user(), "tiers", Instant.parse("2026-12-03T00:00:00Z")),
                        new BlockedUser(other.user(), "autre", Instant.parse("2026-12-01T00:00:00Z")));
    }

    @Test
    @DisplayName("FRD-12 : débloquer lève le blocage sans rendre l'amitié")
    void frd12UnblockDoesNotRestoreTheFriendship() {
        friends.friendships.put(UserPair.of(me.user(), other.user()), InMemoryFriends.NOW);
        handler.block(me.user(), other.user());

        new UnblockUserHandler(friends.blocks()).unblock(me.user(), other.user());

        assertThat(friends.blocks).isEmpty();
        assertThat(friends.friendships).isEmpty();
    }

    @Test
    @DisplayName("FRD-12 : une invitation d'une autre paire n'est pas touchée")
    void frd12OtherPairsKeepTheirInvitations() {
        Person third = friends.person("tiers");
        FriendRequest kept = friends.pending(third, me);

        handler.block(me.user(), other.user());

        assertThat(friends.requests).containsKey(kept.id());
    }
}
