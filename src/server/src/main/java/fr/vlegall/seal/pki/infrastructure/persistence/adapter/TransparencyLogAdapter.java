package fr.vlegall.seal.pki.infrastructure.persistence.adapter;

import fr.vlegall.seal.pki.domain.port.out.TransparencyLog;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.OptionalLong;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** KEY-15 : {@code transparency_log} par {@link JdbcClient}, dans la transaction de l'appelant. */
@Component
class TransparencyLogAdapter implements TransparencyLog {

    /** Verrou consultatif de transaction qui sérialise les ajouts : deux émissions ne partagent jamais un index. */
    private static final long APPEND_LOCK = 0x5EA1_0015L;

    private final JdbcClient jdbc;

    TransparencyLogAdapter(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public long record(byte[] serial, byte[] leafHash, Instant at) {
        jdbc.sql("SELECT pg_advisory_xact_lock(:lock)")
                .param("lock", APPEND_LOCK)
                .query()
                .singleRow();
        return jdbc.sql("INSERT INTO transparency_log (leaf_index, serial, leaf_hash, appended_at)"
                        + " SELECT COALESCE(max(leaf_index) + 1, 0), :serial, :hash, :at FROM transparency_log"
                        + " RETURNING leaf_index")
                .param("serial", serial)
                .param("hash", leafHash)
                .param("at", Timestamp.from(at))
                .query(Long.class)
                .single();
    }

    @Override
    public List<byte[]> leaves(long size) {
        return jdbc.sql("SELECT leaf_hash FROM transparency_log WHERE leaf_index < :size ORDER BY leaf_index")
                .param("size", size)
                .query(byte[].class)
                .list();
    }

    @Override
    public long size() {
        return jdbc.sql("SELECT count(*) FROM transparency_log")
                .query(Long.class)
                .single();
    }

    @Override
    public OptionalLong indexOf(byte[] serial) {
        return jdbc.sql("SELECT leaf_index FROM transparency_log WHERE serial = :serial")
                .param("serial", serial)
                .query(Long.class)
                .optional()
                .map(OptionalLong::of)
                .orElseGet(OptionalLong::empty);
    }
}
