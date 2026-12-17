package fr.vlegall.seal.pki.domain.model;

import fr.vlegall.seal.crypto.Digests;
import java.util.ArrayList;
import java.util.List;

/**
 * KEY-15, ADR 0059, PROTOCOL.md section 13 : arbre de Merkle de la RFC 9162 (section 2.1) sur les empreintes de
 * feuilles du journal de transparence. Les listes reçues sont les feuilles 0 à n-1, dans l'ordre d'émission.
 */
public final class MerkleTree {

    private static final byte LEAF = 0x00;
    private static final byte NODE = 0x01;

    private MerkleTree() {}

    /** Feuille d'un certificat : SHA-256(0x00 ‖ cert_bytes). */
    public static byte[] leafHash(byte[] certBytes) {
        return Digests.sha256(prefixed(LEAF, certBytes));
    }

    /** MTH(D[n]) ; l'arbre vide vaut SHA-256 de la chaîne vide. */
    public static byte[] root(List<byte[]> leaves) {
        if (leaves.isEmpty()) {
            return Digests.sha256(new byte[0]);
        }
        if (leaves.size() == 1) {
            return leaves.getFirst().clone();
        }
        int k = splitPoint(leaves.size());
        return node(root(leaves.subList(0, k)), root(leaves.subList(k, leaves.size())));
    }

    /** PATH(m, D[n]) : la preuve d'inclusion de la feuille {@code index} (RFC 9162, 2.1.3.1). */
    public static List<byte[]> inclusionPath(int index, List<byte[]> leaves) {
        if (index < 0 || index >= leaves.size()) {
            throw new IllegalArgumentException("feuille hors de l'arbre");
        }
        List<byte[]> path = new ArrayList<>();
        collectPath(index, leaves, path);
        return path;
    }

    /** PROOF(m, D[n]) : la preuve de cohérence entre les tailles {@code first} et n (RFC 9162, 2.1.4.1), 0 < m < n. */
    public static List<byte[]> consistencyProof(int first, List<byte[]> leaves) {
        if (first <= 0 || first >= leaves.size()) {
            throw new IllegalArgumentException("tailles incohérentes");
        }
        List<byte[]> proof = new ArrayList<>();
        collectSubproof(first, leaves, true, proof);
        return proof;
    }

    private static void collectPath(int index, List<byte[]> leaves, List<byte[]> path) {
        if (leaves.size() <= 1) {
            return;
        }
        int k = splitPoint(leaves.size());
        if (index < k) {
            collectPath(index, leaves.subList(0, k), path);
            path.add(root(leaves.subList(k, leaves.size())));
        } else {
            collectPath(index - k, leaves.subList(k, leaves.size()), path);
            path.add(root(leaves.subList(0, k)));
        }
    }

    private static void collectSubproof(int m, List<byte[]> leaves, boolean whole, List<byte[]> proof) {
        int n = leaves.size();
        if (m == n) {
            if (!whole) {
                proof.add(root(leaves));
            }
            return;
        }
        int k = splitPoint(n);
        if (m <= k) {
            collectSubproof(m, leaves.subList(0, k), whole, proof);
            proof.add(root(leaves.subList(k, n)));
        } else {
            collectSubproof(m - k, leaves.subList(k, n), false, proof);
            proof.add(root(leaves.subList(0, k)));
        }
    }

    /** Le plus grand k, puissance de 2, strictement inférieur à n (RFC 9162, 2.1.1). */
    private static int splitPoint(int n) {
        return Integer.highestOneBit(n - 1);
    }

    private static byte[] node(byte[] left, byte[] right) {
        byte[] joined = new byte[left.length + right.length];
        System.arraycopy(left, 0, joined, 0, left.length);
        System.arraycopy(right, 0, joined, left.length, right.length);
        return Digests.sha256(prefixed(NODE, joined));
    }

    private static byte[] prefixed(byte prefix, byte[] data) {
        byte[] out = new byte[data.length + 1];
        out[0] = prefix;
        System.arraycopy(data, 0, out, 1, data.length);
        return out;
    }
}
