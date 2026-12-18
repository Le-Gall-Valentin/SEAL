package fr.vlegall.seal.pki.application.handler;

import fr.vlegall.seal.pki.domain.port.out.TransparencyLogAppender;
import fr.vlegall.seal.pki.domain.port.out.TransparencyLogReader;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.OptionalLong;

/** Journal de transparence en mémoire (KEY-15) : les feuilles et les numéros de série, dans l'ordre d'ajout. */
final class InMemoryTransparencyLog implements TransparencyLogAppender, TransparencyLogReader {

    final List<byte[]> serials = new ArrayList<>();
    final List<byte[]> leaves = new ArrayList<>();

    @Override
    public long record(byte[] serial, byte[] leafHash, Instant at) {
        serials.add(serial.clone());
        leaves.add(leafHash.clone());
        return leaves.size() - 1L;
    }

    @Override
    public List<byte[]> leaves(long size) {
        return List.copyOf(leaves.subList(0, Math.toIntExact(size)));
    }

    @Override
    public long size() {
        return leaves.size();
    }

    @Override
    public OptionalLong indexOf(byte[] serial) {
        for (int index = 0; index < serials.size(); index++) {
            if (Arrays.equals(serials.get(index), serial)) {
                return OptionalLong.of(index);
            }
        }
        return OptionalLong.empty();
    }
}
