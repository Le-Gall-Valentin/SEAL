package fr.vlegall.seal.pki.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.pki.application.port.in.TransparencyQuery;
import fr.vlegall.seal.support.MerkleProofs;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("KEY-15 : têtes et preuves du journal de transparence")
class TransparencyHandlerTest {

    private final TestAuthority ca = new TestAuthority();
    private final InMemoryTransparencyLog log = new InMemoryTransparencyLog();

    @Test
    @DisplayName(
            "KEY-15 : la tête est datée à la milliseconde, celle des octets signés, même sous une horloge plus fine")
    void key15HeadIsDatedInMilliseconds() {
        log.record(new byte[16], new byte[32], Instant.EPOCH);
        Clock clock = Clock.fixed(Instant.parse("2026-12-17T12:00:00.123456789Z"), ZoneOffset.UTC);

        TransparencyQuery.SignedHead signed = new TransparencyHandler(ca, log, clock).head();

        assertThat(signed.head().timestamp()).isEqualTo(Instant.parse("2026-12-17T12:00:00.123Z"));
        assertThat(Ed25519.verify(ca.publicKey(), signed.head().encode(), signed.signature()))
                .isTrue();
    }

    private TransparencyHandler filled(int size) {
        for (int i = 0; i < size; i++) {
            log.record(new byte[] {(byte) i}, MerkleProofs.leaf(new byte[] {(byte) i}), Instant.EPOCH);
        }
        return new TransparencyHandler(ca, log, Clock.fixed(Instant.EPOCH, ZoneOffset.UTC));
    }

    private static ErrorCode codeOf(Runnable call) {
        try {
            call.run();
        } catch (SealException refused) {
            return refused.code();
        }
        throw new AssertionError("refus attendu");
    }

    @Test
    @DisplayName("KEY-15 : la dernière feuille, dans l'arbre entier, se prouve sous la racine de la tête signée")
    void key15LastLeafIsProvenUnderTheSignedRoot() {
        TransparencyHandler handler = filled(7);
        byte[] root = handler.head().head().rootHash();

        TransparencyQuery.Inclusion proof = handler.inclusion(new byte[] {6}, 7);

        assertThat(proof.leafIndex()).isEqualTo(6);
        assertThat(MerkleProofs.inclusion(MerkleProofs.leaf(new byte[] {6}), 6, 7, proof.path(), root))
                .isTrue();
    }

    @Test
    @DisplayName(
            "KEY-15 : 400 pour une taille nulle ou au-delà du journal, 404 pour un inconnu ou une feuille hors de l'arbre")
    void key15InclusionRefusals() {
        TransparencyHandler handler = filled(5);

        assertThat(codeOf(() -> handler.inclusion(new byte[] {1}, 0))).isEqualTo(ErrorCode.VALIDATION_FAILED);
        assertThat(codeOf(() -> handler.inclusion(new byte[] {1}, 6))).isEqualTo(ErrorCode.VALIDATION_FAILED);
        assertThat(codeOf(() -> handler.inclusion(new byte[] {9}, 5))).isEqualTo(ErrorCode.NOT_FOUND);
        assertThat(codeOf(() -> handler.inclusion(new byte[] {4}, 4))).isEqualTo(ErrorCode.NOT_FOUND);
    }

    @Test
    @DisplayName("KEY-15 : la preuve de cohérence relie deux têtes signées ; 400 hors de 0 < from < to ≤ taille")
    void key15Consistency() {
        TransparencyHandler handler = filled(3);
        byte[] first = handler.head().head().rootHash();
        filled(4);
        byte[] second = handler.head().head().rootHash();

        List<byte[]> proof = handler.consistency(3, 7);

        assertThat(MerkleProofs.consistency(3, 7, first, second, proof)).isTrue();
        for (long[] sizes : new long[][] {{0, 7}, {7, 7}, {5, 4}, {1, 8}}) {
            assertThat(codeOf(() -> handler.consistency(sizes[0], sizes[1]))).isEqualTo(ErrorCode.VALIDATION_FAILED);
        }
        assertThatThrownBy(() -> handler.consistency(-1, 2)).isInstanceOf(SealException.class);
    }
}
