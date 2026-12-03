package fr.vlegall.seal.conversations.domain.model;

import java.util.Arrays;
import java.util.Objects;

/** GRP-10 : une opération de groupe et la signature Ed25519 de son acteur, telles que le journal les garde. */
public record SignedGroupOp(GroupOp op, byte[] signature) {

    public static final int SIGNATURE_BYTES = 64;

    public SignedGroupOp {
        Objects.requireNonNull(op, "op");
        if (Objects.requireNonNull(signature, "signature").length != SIGNATURE_BYTES) {
            throw new IllegalArgumentException("une signature Ed25519 fait 64 octets");
        }
        signature = signature.clone();
    }

    @Override
    public byte[] signature() {
        return signature.clone();
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof SignedGroupOp that && op.equals(that.op) && Arrays.equals(signature, that.signature);
    }

    @Override
    public int hashCode() {
        return 31 * op.hashCode() + Arrays.hashCode(signature);
    }

    @Override
    public String toString() {
        return "SignedGroupOp[" + op + "]";
    }
}
