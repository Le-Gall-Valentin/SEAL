package fr.vlegall.seal.pki.domain.model;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.support.MerkleProofs;
import fr.vlegall.seal.support.ProtocolVectors;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class MerkleTreeTest {

    private static final ProtocolVectors VECTORS = ProtocolVectors.transparency();
    private static final Base64.Encoder BASE64URL = Base64.getUrlEncoder().withoutPadding();

    private static String encode(byte[] bytes) {
        return BASE64URL.encodeToString(bytes);
    }

    private static List<byte[]> leaves(int size) {
        List<byte[]> leaves = new ArrayList<>();
        VECTORS.value("certificates")
                .valueStream()
                .limit(size)
                .forEach(cert ->
                        leaves.add(MerkleTree.leafHash(Base64.getUrlDecoder().decode(cert.asString()))));
        return leaves;
    }

    private static List<String> encoded(List<byte[]> hashes) {
        return hashes.stream().map(MerkleTreeTest::encode).toList();
    }

    @Test
    @DisplayName("KEY-15 : feuille SHA-256(0x00 ‖ cert_bytes), comme les vecteurs")
    void key15LeafHashes() {
        assertThat(encoded(leaves(8))).containsExactlyElementsOf(strings(VECTORS.value("leafHashes")));
    }

    @Test
    @DisplayName("KEY-15 : racines des arbres de 0 à 8 feuilles (RFC 9162, 2.1.1), l'arbre vide compris")
    void key15Roots() {
        VECTORS.value("roots").forEach(root -> {
            int size = root.get("treeSize").asInt();
            assertThat(encode(MerkleTree.root(leaves(size))))
                    .as("taille %d", size)
                    .isEqualTo(root.get("rootHash").asString());
        });
    }

    @Test
    @DisplayName("KEY-15 : chemins d'inclusion de chaque feuille (RFC 9162, 2.1.3.1)")
    void key15InclusionPaths() {
        VECTORS.value("inclusion").forEach(proof -> {
            int size = proof.get("treeSize").asInt();
            int index = proof.get("leafIndex").asInt();
            assertThat(encoded(MerkleTree.inclusionPath(index, leaves(size))))
                    .as("feuille %d dans %d", index, size)
                    .containsExactlyElementsOf(strings(proof.get("path")));
        });
    }

    @Test
    @DisplayName("KEY-15 : preuves de cohérence entre deux tailles (RFC 9162, 2.1.4.1)")
    void key15ConsistencyProofs() {
        VECTORS.value("consistency").forEach(proof -> {
            int first = proof.get("first").asInt();
            int second = proof.get("second").asInt();
            assertThat(encoded(MerkleTree.consistencyProof(first, leaves(second))))
                    .as("%d → %d", first, second)
                    .containsExactlyElementsOf(strings(proof.get("proof")));
        });
    }

    @Test
    @DisplayName("KEY-15 : la tête SEAL-sth-v1 s'encode comme les vecteurs, et la signature de l'Autorité la couvre")
    void key15SignedTreeHead() {
        JsonNode sth = VECTORS.value("sth");
        JsonNode fields = sth.get("fields");
        SignedTreeHead head = new SignedTreeHead(
                Long.parseLong(fields.get("treeSize").asString()),
                ProtocolVectors.bytes(fields, "rootHash"),
                Instant.ofEpochMilli(Long.parseLong(fields.get("timestamp").asString())));

        assertThat(encode(head.encode())).isEqualTo(sth.get("encoded").asString());
        byte[] authority = ProtocolVectors.bytes(ProtocolVectors.identity().authority(), "publicKey");
        assertThat(Ed25519.verify(authority, head.encode(), ProtocolVectors.bytes(sth, "signature")))
                .isTrue();
    }

    private static List<String> strings(JsonNode array) {
        List<String> values = new ArrayList<>();
        array.forEach(value -> values.add(value.asString()));
        return values;
    }

    @Test
    @DisplayName(
            "KEY-15 : pour 1 à 70 feuilles, chaque chemin et chaque preuve de cohérence passent le vérificateur indépendant")
    void key15ProofsMatchAnIndependentVerifier() {
        List<byte[]> all = new ArrayList<>();
        for (int i = 0; i < 70; i++) {
            all.add(MerkleProofs.leaf(new byte[] {(byte) i, 1}));
        }
        for (int size = 1; size <= 70; size++) {
            List<byte[]> leaves = all.subList(0, size);
            byte[] root = MerkleTree.root(leaves);
            for (int index = 0; index < size; index++) {
                assertThat(MerkleProofs.inclusion(
                                leaves.get(index), index, size, MerkleTree.inclusionPath(index, leaves), root))
                        .as("inclusion %d/%d", index, size)
                        .isTrue();
            }
            for (int first = 1; first < size; first++) {
                byte[] firstRoot = MerkleTree.root(all.subList(0, first));
                assertThat(MerkleProofs.consistency(
                                first, size, firstRoot, root, MerkleTree.consistencyProof(first, leaves)))
                        .as("cohérence %d→%d", first, size)
                        .isTrue();
            }
        }
    }

    @Test
    @DisplayName("KEY-15 : un index ou une taille hors de l'arbre est refusé")
    void key15OutOfRangeIsRefused() {
        List<byte[]> leaves = leaves(4);

        assertThatThrownBy(() -> MerkleTree.inclusionPath(-1, leaves)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> MerkleTree.inclusionPath(4, leaves)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> MerkleTree.consistencyProof(0, leaves)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> MerkleTree.consistencyProof(4, leaves)).isInstanceOf(IllegalArgumentException.class);
    }
}
