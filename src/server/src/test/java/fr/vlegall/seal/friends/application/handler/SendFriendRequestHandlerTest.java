package fr.vlegall.seal.friends.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.domain.model.Block;
import fr.vlegall.seal.friends.domain.model.Direction;
import fr.vlegall.seal.friends.domain.model.Friend;
import fr.vlegall.seal.friends.domain.model.FriendRequest;
import fr.vlegall.seal.friends.domain.model.InvitationOutcome;
import fr.vlegall.seal.friends.domain.model.Person;
import fr.vlegall.seal.friends.domain.model.RequestStatus;
import fr.vlegall.seal.friends.domain.model.UserPair;
import fr.vlegall.seal.friends.domain.port.out.BlockRepository;
import fr.vlegall.seal.friends.domain.port.out.DirectoryPort;
import fr.vlegall.seal.friends.domain.port.out.FriendRequestRepository;
import fr.vlegall.seal.friends.domain.port.out.FriendsEventPort;
import fr.vlegall.seal.friends.domain.port.out.FriendshipRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** FRD-01, FRD-03 : ordre des contrôles de l'invitation, vu par les ports qu'il interroge. */
@DisplayName("FRD-03 : contrôles de l'invitation")
class SendFriendRequestHandlerTest {

    private static final UserId SENDER = new UserId(UUID.fromString("0192f7a1-0000-7000-8000-000000000001"));
    private static final UserId RECEIVER = new UserId(UUID.fromString("0192f7a1-0000-7000-8000-000000000002"));
    private static final Instant NOW = Instant.parse("2026-11-23T12:00:00Z");

    private final List<String> calls = new ArrayList<>();
    private final List<String> notified = new ArrayList<>();
    private boolean blocked;
    private boolean open = true;
    private boolean friends;
    private Optional<FriendRequest> pending = Optional.empty();
    /** Une invitation concurrente de la paire passe juste avant la création, qui n'insère rien. */
    private boolean conflict;
    /** Ce que la relecture trouve après le conflit. */
    private Optional<FriendRequest> afterConflict = Optional.empty();

    private SendFriendRequestHandler handler() {
        DirectoryPort directory = new DirectoryPort() {
            @Override
            public Optional<Person> findActiveByUsername(String username) {
                return Optional.of(new Person(RECEIVER, username, "Sarah"));
            }

            @Override
            public List<Person> activeProfiles(Collection<UserId> users) {
                throw new UnsupportedOperationException();
            }

            @Override
            public boolean lockActive(UserId user) {
                return true;
            }

            @Override
            public boolean acceptsInvitations(UserId user) {
                calls.add("policy");
                return open;
            }
        };
        FriendshipRepository friendships = new FriendshipRepository() {
            @Override
            public boolean exists(UserPair pair) {
                calls.add("friends");
                return friends;
            }

            @Override
            public boolean create(UserPair pair, Instant since) {
                throw new UnsupportedOperationException();
            }

            @Override
            public java.util.Set<UserId> friendsOf(UserId user) {
                throw new UnsupportedOperationException();
            }

            @Override
            public boolean dissolve(UserPair pair) {
                throw new UnsupportedOperationException();
            }

            @Override
            public List<Friend> of(UserId user, Optional<UserId> after, int limit) {
                throw new UnsupportedOperationException();
            }

            @Override
            public int countAmong(UserId user, Collection<UserId> others) {
                throw new UnsupportedOperationException();
            }

            @Override
            public void forgetAllOf(UserId user) {
                throw new UnsupportedOperationException("ACC-07 : testé en intégration");
            }
        };
        FriendRequestRepository requests = new FriendRequestRepository() {
            @Override
            public void lockPair(UserPair pair) {
                calls.add("lock");
            }

            @Override
            public Optional<FriendRequest> pendingBetween(UserPair pair) {
                calls.add("pending");
                return calls.contains("create") ? afterConflict : pending;
            }

            @Override
            public Optional<FriendRequest> createPending(UserId sender, UserId receiver, Instant createdAt) {
                calls.add("create");
                if (conflict) {
                    return Optional.empty();
                }
                return Optional.of(new FriendRequest(UUID.randomUUID(), sender, receiver, RequestStatus.PENDING, NOW));
            }

            @Override
            public Optional<FriendRequest> lockPending(UUID id) {
                throw new UnsupportedOperationException();
            }

            @Override
            public void close(UUID id, RequestStatus status, Instant respondedAt) {
                throw new UnsupportedOperationException();
            }

            @Override
            public List<FriendRequest> pending(UserId user, Direction direction, Optional<UUID> after, int limit) {
                throw new UnsupportedOperationException();
            }

            @Override
            public void forgetPendingBetween(UserPair pair) {
                throw new UnsupportedOperationException();
            }

            @Override
            public void forgetAllOf(UserId user) {
                throw new UnsupportedOperationException("ACC-07 : testé en intégration");
            }
        };
        FriendsEventPort events = new FriendsEventPort() {
            @Override
            public void requestSent(UserId sender, UserId receiver, UUID requestId) {
                calls.add("journal");
            }

            @Override
            public void requestAccepted(UserId receiver, UserId sender, UUID requestId) {
                throw new UnsupportedOperationException();
            }

            @Override
            public void friendRemoved(UserId user, UserId formerFriend) {
                throw new UnsupportedOperationException();
            }
        };
        return new SendFriendRequestHandler(
                directory,
                new BlockRepository() {
                    @Override
                    public boolean blockedEitherWay(UserPair pair) {
                        calls.add("blocks");
                        return blocked;
                    }

                    @Override
                    public boolean block(UserId blocker, UserId target, Instant at) {
                        throw new UnsupportedOperationException();
                    }

                    @Override
                    public void unblock(UserId blocker, UserId target) {
                        throw new UnsupportedOperationException();
                    }

                    @Override
                    public List<Block> blockedBy(UserId blocker) {
                        throw new UnsupportedOperationException();
                    }

                    @Override
                    public void forgetAllOf(UserId user) {
                        throw new UnsupportedOperationException("ACC-07 : testé en intégration");
                    }
                },
                friendships,
                requests,
                events,
                InMemoryFriends.notifications(notified),
                Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    @DisplayName("FRD-04 : une invitation créée est annoncée au seul destinataire ; un refus n'annonce rien")
    void frd04CreatedInvitationIsAnnouncedToTheReceiverOnly() {
        assertThat(handler().send(SENDER, "sarah")).isInstanceOf(InvitationOutcome.Sent.class);
        assertThat(notified).containsExactly("request:" + RECEIVER.value());

        notified.clear();
        open = false;
        assertThat(handler().send(SENDER, "sarah")).isInstanceOf(InvitationOutcome.CannotInvite.class);
        assertThat(notified).isEmpty();
    }

    @Test
    @DisplayName(
            "FRD-03 : un blocage lit aussi amitié, invitations et politique, pour ne pas se distinguer par le temps")
    void frd03BlockReadsEverythingBeforeDeciding() {
        blocked = true;
        open = false;

        assertThat(handler().send(SENDER, "sarah")).isInstanceOf(InvitationOutcome.CannotInvite.class);
        assertThat(calls).contains("blocks", "friends", "pending", "policy").doesNotContain("create");
    }

    @Test
    @DisplayName("FRD-03 : invitations fermées : mêmes lectures que le blocage, même issue")
    void frd03ClosedInvitationsReadTheSame() {
        open = false;

        assertThat(handler().send(SENDER, "sarah")).isInstanceOf(InvitationOutcome.CannotInvite.class);
        assertThat(calls).contains("blocks", "friends", "pending", "policy").doesNotContain("create");
    }

    @Test
    @DisplayName("ADR 0037, point 9 : déjà amis passe avant les invitations fermées")
    void adr0037AlreadyFriendsBeforeClosedInvitations() {
        open = false;
        friends = true;

        assertThat(handler().send(SENDER, "sarah")).isInstanceOf(InvitationOutcome.AlreadyFriends.class);
    }

    @Test
    @DisplayName("ADR 0037, point 9 : une invitation reçue passe avant les invitations fermées de son émetteur")
    void adr0037IncomingRequestBeforeClosedInvitations() {
        open = false;
        UUID id = UUID.randomUUID();
        pending = Optional.of(new FriendRequest(id, RECEIVER, SENDER, RequestStatus.PENDING, NOW));

        assertThat(handler().send(SENDER, "sarah")).isEqualTo(new InvitationOutcome.IncomingExists(id));
    }

    @Test
    @DisplayName("FRD-03 : le blocage passe avant tout le reste")
    void frd03BlockComesFirst() {
        blocked = true;
        friends = true;

        assertThat(handler().send(SENDER, "sarah")).isInstanceOf(InvitationOutcome.CannotInvite.class);
    }

    @Test
    @DisplayName("FRD-01 : la paire est verrouillée avant de lire amitié et invitations, jusqu'à la création")
    void frd01PairIsLockedBeforeItsChecks() {
        assertThat(handler().send(SENDER, "sarah")).isInstanceOf(InvitationOutcome.Sent.class);
        assertThat(calls).containsSubsequence("lock", "friends", "pending", "create", "journal");
        assertThat(calls.indexOf("lock")).isLessThan(calls.indexOf("blocks"));
    }

    @Test
    @DisplayName(
            "FRD-01 : création refusée par une invitation concurrente de l'autre : relue, 409 avec son identifiant")
    void frd01ConflictRereadsTheIncomingRequest() {
        conflict = true;
        UUID id = UUID.randomUUID();
        afterConflict = Optional.of(new FriendRequest(id, RECEIVER, SENDER, RequestStatus.PENDING, NOW));

        assertThat(handler().send(SENDER, "sarah")).isEqualTo(new InvitationOutcome.IncomingExists(id));
        assertThat(calls).doesNotContain("journal");
    }

    @Test
    @DisplayName("FRD-01 : création refusée sans invitation relue : 409 REQUEST_ALREADY_PENDING, rien de journalisé")
    void frd01ConflictWithoutRereadIsAlreadyPending() {
        conflict = true;

        assertThat(handler().send(SENDER, "sarah")).isInstanceOf(InvitationOutcome.AlreadyPending.class);
        assertThat(calls).doesNotContain("journal");
    }
}
