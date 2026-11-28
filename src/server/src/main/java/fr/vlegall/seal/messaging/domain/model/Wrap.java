package fr.vlegall.seal.messaging.domain.model;

import java.util.Objects;
import java.util.UUID;

/** CDC 7.3 : encapsulation de la CEK pour un destinataire, telle que le serveur la voit (MSG-21). */
public record Wrap(UUID recipientId, byte[] ekId, byte[] enc, byte[] wrappedCek) {

    public static final int EK_ID_BYTES = 16;
    public static final int ENC_BYTES = 32;
    public static final int WRAPPED_CEK_BYTES = 48;

    public Wrap {
        Objects.requireNonNull(recipientId, "recipientId");
        ekId = sized(ekId, EK_ID_BYTES);
        enc = sized(enc, ENC_BYTES);
        wrappedCek = sized(wrappedCek, WRAPPED_CEK_BYTES);
    }

    private static byte[] sized(byte[] value, int length) {
        if (value == null || value.length != length) {
            throw new MessageException.Invalid();
        }
        return value.clone();
    }

    /** SEC-21 : le destinataire seul, sans octets. */
    @Override
    public String toString() {
        return "Wrap[recipientId=" + recipientId + "]";
    }

    @Override
    public byte[] ekId() {
        return ekId.clone();
    }

    @Override
    public byte[] enc() {
        return enc.clone();
    }

    @Override
    public byte[] wrappedCek() {
        return wrappedCek.clone();
    }
}
