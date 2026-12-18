package fr.vlegall.seal.support;

import fr.vlegall.seal.crypto.Digests;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Vérificateurs de la RFC 9162 (2.1.3.2 et 2.1.4.2), écrits à part du code de production : un test qui les emploie
 * juge les preuves servies comme le ferait le client, sans réutiliser l'arbre qui les a produites (KEY-15).
 */
public final class MerkleProofs {

    private MerkleProofs() {}

    public static boolean inclusion(byte[] leaf, long index, long size, List<byte[]> path, byte[] root) {
        if (index >= size) {
            return false;
        }
        long fn = index;
        long sn = size - 1;
        byte[] r = leaf;
        for (byte[] p : path) {
            if (sn == 0) {
                return false;
            }
            if ((fn & 1) == 1 || fn == sn) {
                r = node(p, r);
                if ((fn & 1) == 0) {
                    while ((fn & 1) == 0 && fn != 0) {
                        fn >>= 1;
                        sn >>= 1;
                    }
                }
            } else {
                r = node(r, p);
            }
            fn >>= 1;
            sn >>= 1;
        }
        return sn == 0 && Arrays.equals(r, root);
    }

    public static boolean consistency(
            long first, long second, byte[] firstRoot, byte[] secondRoot, List<byte[]> proof) {
        if (first <= 0 || first >= second || proof.isEmpty()) {
            return false;
        }
        List<byte[]> path = new ArrayList<>(proof);
        if ((first & (first - 1)) == 0) {
            path.addFirst(firstRoot);
        }
        long fn = first - 1;
        long sn = second - 1;
        while ((fn & 1) == 1) {
            fn >>= 1;
            sn >>= 1;
        }
        byte[] fr = path.getFirst();
        byte[] sr = path.getFirst();
        for (byte[] c : path.subList(1, path.size())) {
            if (sn == 0) {
                return false;
            }
            if ((fn & 1) == 1 || fn == sn) {
                fr = node(c, fr);
                sr = node(c, sr);
                if ((fn & 1) == 0) {
                    while ((fn & 1) == 0 && fn != 0) {
                        fn >>= 1;
                        sn >>= 1;
                    }
                }
            } else {
                sr = node(sr, c);
            }
            fn >>= 1;
            sn >>= 1;
        }
        return Arrays.equals(fr, firstRoot) && Arrays.equals(sr, secondRoot) && sn == 0;
    }

    public static byte[] leaf(byte[] certBytes) {
        byte[] data = new byte[certBytes.length + 1];
        System.arraycopy(certBytes, 0, data, 1, certBytes.length);
        return Digests.sha256(data);
    }

    private static byte[] node(byte[] left, byte[] right) {
        byte[] data = new byte[1 + left.length + right.length];
        data[0] = 1;
        System.arraycopy(left, 0, data, 1, left.length);
        System.arraycopy(right, 0, data, 1 + left.length, right.length);
        return Digests.sha256(data);
    }
}
