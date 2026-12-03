package fr.vlegall.seal.messaging.domain.model;

import java.util.Arrays;
import java.util.Objects;

/** NR-04 : un accusé et la signature de l'IK de son destinataire sur ses octets canoniques (PROTOCOL.md, section 10). */
public record SignedReceipt(Receipt receipt, byte[] signature) {

    public SignedReceipt {
        Objects.requireNonNull(receipt, "receipt");
        signature = Objects.requireNonNull(signature, "signature").clone();
    }

    @Override
    public byte[] signature() {
        return signature.clone();
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof SignedReceipt that
                && receipt.equals(that.receipt)
                && Arrays.equals(signature, that.signature);
    }

    @Override
    public int hashCode() {
        return 31 * receipt.hashCode() + Arrays.hashCode(signature);
    }

    @Override
    public String toString() {
        return "SignedReceipt[" + receipt + "]";
    }
}
