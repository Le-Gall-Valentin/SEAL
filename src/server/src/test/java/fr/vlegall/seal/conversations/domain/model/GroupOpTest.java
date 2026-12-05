package fr.vlegall.seal.conversations.domain.model;

import static fr.vlegall.seal.support.ProtocolVectors.bytes;
import static fr.vlegall.seal.support.ProtocolVectors.instant;
import static fr.vlegall.seal.support.ProtocolVectors.u64;
import static fr.vlegall.seal.support.ProtocolVectors.uuid;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.support.ProtocolVectors;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;

/** GRP-10, GRP-12 : opération de groupe signée (CDC 8.2, PROTOCOL.md section 12, ADR 0051). */
@DisplayName("GRP-10 : opération de groupe signée")
class GroupOpTest {

    private static final ProtocolVectors VECTORS = ProtocolVectors.groupOps();

    static GroupOp op(JsonNode fields) {
        return new GroupOp(
                new ConversationId(uuid(fields, "conversationId")),
                u64(fields, "seq"),
                bytes(fields, "prevHash"),
                new UserId(uuid(fields, "actorId")),
                bytes(fields, "actorCertSerial"),
                GroupOpType.fromCode(fields.get("type").intValue()),
                fields.get("targets")
                        .valueStream()
                        .map(target -> new UserId(UUID.fromString(target.asString())))
                        .toList(),
                fields.get("name").asString(),
                instant(fields, "at"));
    }

    /** Clé publique de l'acteur d'une opération des vecteurs. */
    static byte[] actorKey(JsonNode fields) {
        String actor = fields.get("actorId").asString();
        return VECTORS.section("members")
                .valueStream()
                .filter(member -> member.get("userId").asString().equals(actor))
                .map(member -> bytes(member, "publicKey"))
                .findFirst()
                .orElseThrow();
    }

    @TestFactory
    @DisplayName(
            "GRP-10 : chaque opération des vecteurs est encodée à l'octet près, avec son opHash, et son acteur la signe")
    Stream<DynamicTest> grp10OpsMatchTheVectors() {
        return VECTORS.cases("chain")
                .map(vector -> DynamicTest.dynamicTest(vector.get("name").asString(), () -> {
                    GroupOp op = op(vector.get("fields"));
                    assertThat(op.encode()).isEqualTo(bytes(vector, "encoded"));
                    assertThat(op.hash()).isEqualTo(bytes(vector, "opHash"));
                    assertThat(Ed25519.verify(actorKey(vector.get("fields")), op.encode(), bytes(vector, "signature")))
                            .isTrue();
                    assertThat(GroupOp.decode(op.encode())).isEqualTo(op);
                }));
    }

    @TestFactory
    @DisplayName("QA-04 : une opération de forme invalide (cibles non triées, LEAVE avec cible) est refusée")
    Stream<DynamicTest> qa04ShapeForgeriesAreRejected() {
        return forgeries("shape")
                .map(forgery -> DynamicTest.dynamicTest(
                        forgery.get("name").asString(),
                        () -> assertThatThrownBy(() -> op(forgery.get("fields")))
                                .isInstanceOf(IllegalArgumentException.class)));
    }

    @TestFactory
    @DisplayName("QA-04 : une opération signée par un autre compte que son acteur ne se vérifie pas")
    Stream<DynamicTest> qa04SignatureForgeriesAreRejected() {
        return forgeries("signature")
                .map(forgery -> DynamicTest.dynamicTest(
                        forgery.get("name").asString(),
                        () -> assertThat(Ed25519.verify(
                                        actorKey(forgery.get("fields")),
                                        op(forgery.get("fields")).encode(),
                                        bytes(forgery, "signature")))
                                .isFalse()));
    }

    @Test
    @DisplayName("GRP-10 : seq 1 pour CREATE seul, prevHash de 32 octets, date en millisecondes, nom selon le type")
    void grp10OpRejectsMalformedFields() {
        ConversationId group = new ConversationId(UUID.randomUUID());
        UserId actor = new UserId(UUID.randomUUID());
        Instant at = Instant.parse("2026-12-03T10:00:00.123Z");
        List<UserId> none = List.of();
        assertThatThrownBy(() -> new GroupOp(
                        group, 2, new byte[32], actor, new byte[16], GroupOpType.LEAVE, none, "", at.plusNanos(1)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(
                        () -> new GroupOp(group, 1, new byte[32], actor, new byte[16], GroupOpType.LEAVE, none, "", at))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(
                        () -> new GroupOp(group, 2, new byte[31], actor, new byte[16], GroupOpType.LEAVE, none, "", at))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() ->
                        new GroupOp(group, 2, new byte[32], actor, new byte[16], GroupOpType.RENAME, none, "", at))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() ->
                        new GroupOp(group, 2, new byte[32], actor, new byte[16], GroupOpType.LEAVE, none, "nom", at))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new GroupOp(
                        group, 2, new byte[32], actor, new byte[16], GroupOpType.RENAME, none, "x".repeat(65), at))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> GroupOpType.fromCode(6)).isInstanceOf(IllegalArgumentException.class);
    }

    private static Stream<JsonNode> forgeries(String reason) {
        List<JsonNode> matching = VECTORS.cases("forgeries")
                .filter(forgery -> reason.equals(forgery.get("rejectedBy").asString()))
                .toList();
        assertThat(matching).as("falsifications « " + reason + " »").isNotEmpty();
        return matching.stream();
    }
}
