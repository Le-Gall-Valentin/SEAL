package fr.vlegall.seal.keys.infrastructure.persistence.adapter;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.domain.model.SavedVault;
import fr.vlegall.seal.keys.domain.model.Vault;
import fr.vlegall.seal.keys.domain.port.out.VaultRepository;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** {@code key_vaults} par {@link JdbcClient}, dans la transaction en cours s'il y en a une. */
@Component
public class VaultRepositoryAdapter implements VaultRepository {

    private static final String UPDATE = "UPDATE key_vaults SET version = :version, kek_salt = :salt,"
            + " vdk_nonce = :nonceK, wrapped_vdk = :wrappedVdk, blob_nonce = :nonceB, blob = :blob, updated_at = :now";

    private final JdbcClient jdbc;
    private final Clock clock;

    public VaultRepositoryAdapter(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Override
    public Optional<SavedVault> find(UserId user) {
        return jdbc.sql("SELECT version, kek_salt, vdk_nonce, wrapped_vdk, blob_nonce, blob, recovery_key_at"
                        + " FROM key_vaults WHERE user_id = :user")
                .param("user", user.value())
                .query((row, number) -> new SavedVault(
                        new Vault(
                                row.getLong("version"),
                                row.getBytes("kek_salt"),
                                row.getBytes("vdk_nonce"),
                                row.getBytes("wrapped_vdk"),
                                row.getBytes("blob_nonce"),
                                row.getBytes("blob")),
                        row.getTimestamp("recovery_key_at").toInstant()))
                .optional();
    }

    /**
     * ADR 0025, point 6 : la version 1 ne s'écrit que s'il n'y a pas de coffre ({@code ON CONFLICT DO NOTHING}), les
     * suivantes que sur la version précédente ({@code WHERE version = :previous}). De deux écritures concurrentes de la
     * même version, une seule passe. KEY-35, ADR 0054 (décision 15) : une version suivante garde l'enveloppe de la clé
     * de récupération ({@code kek_salt}, {@code vdk_nonce}, {@code wrapped_vdk}) ; seule
     * {@link #saveWithNewRecoveryKey}, sous sudo, la renouvelle.
     */
    @Override
    public boolean save(UserId user, Vault vault) {
        return write(
                user,
                vault,
                vault.version() == 1
                        ? "INSERT INTO key_vaults (user_id, version, kek_salt, vdk_nonce, wrapped_vdk, blob_nonce, blob,"
                                + " updated_at, recovery_key_at)"
                                + " VALUES (:user, :version, :salt, :nonceK, :wrappedVdk, :nonceB, :blob, :now, :now)"
                                + " ON CONFLICT (user_id) DO NOTHING"
                        : UPDATE
                                + " WHERE user_id = :user AND version = :previous AND kek_salt = :salt"
                                + " AND vdk_nonce = :nonceK AND wrapped_vdk = :wrappedVdk");
    }

    /** ADR 0054 (décision 3) : comme la version suivante de {@link #save}, la date de la clé de récupération en plus. */
    @Override
    public boolean saveWithNewRecoveryKey(UserId user, Vault vault) {
        return write(user, vault, UPDATE + ", recovery_key_at = :now WHERE user_id = :user AND version = :previous");
    }

    private boolean write(UserId user, Vault vault, String sql) {
        return jdbc.sql(sql)
                        .param("user", user.value())
                        .param("version", vault.version())
                        .param("previous", vault.version() - 1)
                        .param("salt", vault.salt())
                        .param("nonceK", vault.nonceK())
                        .param("wrappedVdk", vault.wrappedVdk())
                        .param("nonceB", vault.nonceB())
                        .param("blob", vault.blob())
                        .param("now", Timestamp.from(clock.instant()))
                        .update()
                == 1;
    }

    @Override
    public void forget(UserId user) {
        jdbc.sql("DELETE FROM key_vaults WHERE user_id = :user")
                .param("user", user.value())
                .update();
    }
}
