package fr.vlegall.seal.security.session;

import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import org.jspecify.annotations.Nullable;

/**
 * AUTH-54, ADR 0055 (décision 13) : IP d'une session, tronquée avant d'être gardée : IPv4 réduite à son /24
 * ({@code a.b.c.x}), IPv6 à son /48 suivi de {@code ::x}. Seul un littéral est lu, jamais un nom à résoudre.
 */
public final class TruncatedIp {

    private TruncatedIp() {}

    /** L'adresse tronquée, ou {@code null} si ce n'est pas un littéral IP. */
    public static @Nullable String of(@Nullable String address) {
        if (address == null || address.isBlank()) {
            return null;
        }
        InetAddress parsed;
        try {
            parsed = InetAddress.ofLiteral(address.strip());
        } catch (IllegalArgumentException e) {
            return null;
        }
        byte[] bytes = parsed.getAddress();
        if (parsed instanceof Inet4Address) {
            return (bytes[0] & 0xFF) + "." + (bytes[1] & 0xFF) + "." + (bytes[2] & 0xFF) + ".x";
        }
        if (parsed instanceof Inet6Address) {
            return Integer.toHexString(((bytes[0] & 0xFF) << 8) | (bytes[1] & 0xFF)) + ":"
                    + Integer.toHexString(((bytes[2] & 0xFF) << 8) | (bytes[3] & 0xFF)) + ":"
                    + Integer.toHexString(((bytes[4] & 0xFF) << 8) | (bytes[5] & 0xFF)) + "::x";
        }
        return null;
    }
}
