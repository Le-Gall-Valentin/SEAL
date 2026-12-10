package fr.vlegall.seal.friends.infrastructure.web;

import static fr.vlegall.seal.friends.infrastructure.web.FriendsTestClient.REQUESTS;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.Race;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestRelations;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** FRD-12, ADR 0056 (décision 6) : {@code /api/v1/account/blocks}. */
@SealIntegrationTest
class BlockIT {

    private static final String BLOCKS = "/api/v1/account/blocks";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private MutableClock clock;

    @AfterEach
    void reset() {
        mail.reset();
        clock.reset();
    }

    private FriendsTestClient account(String prefix) throws Exception {
        return FriendsTestClient.fresh(mvc, mail, prefix);
    }

    private ResultActions block(FriendsTestClient actor, UUID target) throws Exception {
        return mvc.perform(actor.unsafe(post(BLOCKS), Map.of("userId", target.toString())));
    }

    private ResultActions unblock(FriendsTestClient actor, UUID target) throws Exception {
        return mvc.perform(actor.unsafe(delete(BLOCKS + "/" + target), null));
    }

    private long count(String sql, UUID a, UUID b) {
        return jdbc.sql(sql).param("a", a).param("b", b).query(Long.class).single();
    }

    private long friendships(UUID a, UUID b) {
        return count(
                "SELECT count(*) FROM friendships WHERE user_low = LEAST(:a, :b) AND user_high = GREATEST(:a, :b)",
                a,
                b);
    }

    private long pending(UUID a, UUID b) {
        return count(
                "SELECT count(*) FROM friend_requests WHERE status = 'PENDING' AND sender_id IN (:a, :b)"
                        + " AND receiver_id IN (:a, :b)",
                a,
                b);
    }

    private long blocks(UUID blocker, UUID blocked) {
        return count("SELECT count(*) FROM blocks WHERE blocker_id = :a AND blocked_id = :b", blocker, blocked);
    }

    @Test
    @DisplayName("FRD-12 : bloquer un ami efface l'amitié ; aucun des deux ne peut plus inviter l'autre")
    void frd12BlockingAFriendDissolvesTheFriendship() throws Exception {
        FriendsTestClient alice = account("bla");
        FriendsTestClient bob = account("blb");
        TestRelations.befriend(jdbc, alice.id, bob.id);

        block(alice, bob.id).andExpect(status().isNoContent());

        assertThat(friendships(alice.id, bob.id)).isZero();
        assertThat(blocks(alice.id, bob.id)).isEqualTo(1);
        bob.invite(alice.username)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CANNOT_INVITE"));
        alice.invite(bob.username)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CANNOT_INVITE"));
        mvc.perform(alice.safe(get(BLOCKS)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].userId").value(bob.id.toString()))
                .andExpect(jsonPath("$[0].username").value(bob.username))
                .andExpect(jsonPath("$[0].blockedAt").isString())
                .andExpect(jsonPath("$[0].displayName").doesNotExist());
        // Le compte bloqué n'apprend rien par sa propre liste.
        mvc.perform(bob.safe(get(BLOCKS)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    @DisplayName("FRD-12 : après un blocage, la directe rend NOT_FRIENDS ; un groupe commun garde ses deux membres")
    void frd12DirectIsRefusedButCommonGroupsStay() throws Exception {
        FriendsTestClient alice = account("dga");
        FriendsTestClient bob = account("dgb");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);

        block(bob, alice.id).andExpect(status().isNoContent());

        mvc.perform(alice.unsafe(post("/api/v1/conversations/direct"), Map.of("userId", bob.id.toString())))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("NOT_FRIENDS"));
        assertThat(jdbc.sql("SELECT count(*) FROM conversation_members WHERE conversation_id = ? AND left_at IS NULL")
                        .param(group)
                        .query(Long.class)
                        .single())
                .isEqualTo(2);
    }

    @Test
    @DisplayName("FRD-12 : bloquer efface l'invitation en attente, qu'elle soit envoyée ou reçue")
    void frd12BlockingErasesPendingInvitationsBothWays() throws Exception {
        FriendsTestClient alice = account("bia");
        FriendsTestClient bob = account("bib");
        FriendsTestClient carol = account("bic");
        UUID received = bob.inviteOk(alice);
        alice.inviteOk(carol);

        block(alice, bob.id).andExpect(status().isNoContent());
        block(alice, carol.id).andExpect(status().isNoContent());

        assertThat(pending(alice.id, bob.id)).isZero();
        assertThat(pending(alice.id, carol.id)).isZero();
        mvc.perform(alice.unsafe(post(REQUESTS + "/" + received + "/accept"), null))
                .andExpect(status().isNotFound());
        assertThat(friendships(alice.id, bob.id)).isZero();
    }

    @Test
    @DisplayName("FRD-12 : bloquer et débloquer sont idempotents ; débloquer ne rend pas l'amitié mais rouvre les"
            + " invitations")
    void frd12BlockAndUnblockAreIdempotent() throws Exception {
        FriendsTestClient alice = account("ida");
        FriendsTestClient bob = account("idb");
        TestRelations.befriend(jdbc, alice.id, bob.id);

        block(alice, bob.id).andExpect(status().isNoContent());
        block(alice, bob.id).andExpect(status().isNoContent());
        assertThat(blocks(alice.id, bob.id)).isEqualTo(1);

        unblock(alice, bob.id).andExpect(status().isNoContent());
        unblock(alice, bob.id).andExpect(status().isNoContent());
        assertThat(blocks(alice.id, bob.id)).isZero();
        assertThat(friendships(alice.id, bob.id)).isZero();
        bob.inviteOk(alice);
    }

    @Test
    @DisplayName("FRD-12 : la liste va du plus récent au plus ancien")
    void frd12ListsNewestFirst() throws Exception {
        FriendsTestClient alice = account("ora");
        FriendsTestClient bob = account("orb");
        FriendsTestClient carol = account("orc");

        block(alice, bob.id).andExpect(status().isNoContent());
        clock.advance(Duration.ofMinutes(1));
        block(alice, carol.id).andExpect(status().isNoContent());

        mvc.perform(alice.safe(get(BLOCKS)))
                .andExpect(jsonPath("$[0].userId").value(carol.id.toString()))
                .andExpect(jsonPath("$[1].userId").value(bob.id.toString()));
    }

    @Test
    @DisplayName("FRD-12 : soi-même, 400 VALIDATION_FAILED ; compte inconnu, en attente ou supprimé, 404 NOT_FOUND")
    void frd12RejectsSelfAndAbsentAccounts() throws Exception {
        FriendsTestClient alice = account("rja");
        FriendsTestClient gone = account("rjg");
        TestRelations.deactivate(jdbc, gone.id);
        UUID waiting = alice.client
                .register(FriendsTestClient.name("rjw") + "@exemple.ca", FriendsTestClient.name("rjw"))
                .id();

        block(alice, alice.id)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        for (UUID target : List.of(UUID.randomUUID(), gone.id, waiting)) {
            block(alice, target)
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        }
        mvc.perform(alice.unsafe(post(BLOCKS), Map.of("userId", alice.id.toString(), "reason", "spam")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        mvc.perform(alice.unsafe(post(BLOCKS), Map.of()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        assertThat(jdbc.sql("SELECT count(*) FROM blocks WHERE blocker_id = ?")
                        .param(alice.id)
                        .query(Long.class)
                        .single())
                .isZero();
    }

    @Test
    @DisplayName("QA-05 : 401 sans session, 403 sans jeton CSRF, 403 pour une session restreinte")
    void qa05AccessRules() throws Exception {
        FriendsTestClient alice = account("aca");
        UUID other = UUID.randomUUID();

        mvc.perform(alice.client.from(get(BLOCKS)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(alice.client
                        .from(post(BLOCKS))
                        .cookie(alice.session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\":\"" + other + "\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(alice.client.from(delete(BLOCKS + "/" + other)).cookie(alice.session))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        var pendingAccount =
                alice.client.register(FriendsTestClient.name("acp") + "@exemple.ca", FriendsTestClient.name("acp"));
        mvc.perform(alice.client.from(get(BLOCKS)).cookie(pendingAccount.session()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    @DisplayName("FRD-12, ADR 0037 : bloquer pendant que l'autre accepte laisse un état cohérent : ni amitié ni"
            + " invitation, le blocage posé")
    void frd12BlockingWhileTheOtherAcceptsLeavesAConsistentState() throws Exception {
        for (int round = 0; round < 3; round++) {
            FriendsTestClient alice = account("rca");
            FriendsTestClient bob = account("rcb");
            UUID request = alice.inviteOk(bob);

            List<Integer> statuses = Race.run(
                    2,
                    index -> (index == 0
                                    ? block(alice, bob.id)
                                    : mvc.perform(bob.unsafe(post(REQUESTS + "/" + request + "/accept"), null)))
                            .andReturn()
                            .getResponse()
                            .getStatus());

            assertThat(statuses.get(0)).isEqualTo(204);
            assertThat(statuses.get(1)).isIn(204, 404);
            assertThat(friendships(alice.id, bob.id)).isZero();
            assertThat(pending(alice.id, bob.id)).isZero();
            assertThat(blocks(alice.id, bob.id)).isEqualTo(1);
        }
    }
}
