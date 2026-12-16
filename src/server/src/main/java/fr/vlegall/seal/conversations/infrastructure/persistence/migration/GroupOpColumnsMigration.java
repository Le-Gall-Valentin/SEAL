package fr.vlegall.seal.conversations.infrastructure.persistence.migration;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.GroupOp;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.UUID;
import org.flywaydb.core.api.MigrationVersion;
import org.flywaydb.core.api.migration.Context;
import org.flywaydb.core.api.migration.JavaMigration;
import org.springframework.stereotype.Component;

/**
 * ADR 0057 (décision 11), Q5 de l'audit de la PR 3 du lot 5 : la V13 ajoute à {@code group_ops} le type et les cibles
 * de chaque opération, décodés de ses octets signés ({@link GroupOp#decode}) — le SQL ne sait pas lire l'encodage
 * canonique. Ils bornent la lecture du journal d'un groupe quitté (ADR 0056, décision 30). Une migration Java, donc un
 * bean que Spring Boot passe à Flyway.
 *
 * <p>Flyway ne calcule pas d'empreinte d'une migration Java : ce que fait la V13 dépend de {@link GroupOp#decode} pour
 * le format v1, figé par les vecteurs {@code src/protocol/vectors/group-ops.json} que vérifie {@code GroupOpTest}. Un
 * nouveau format prend une nouvelle version, jamais une modification de la v1 (PROTOCOL.md, section 12). Les lignes
 * sont lues par paquets et écrites par lots de {@value #BATCH}, sans tout charger en mémoire (ADR 0057, décision 13).
 */
@Component
public class GroupOpColumnsMigration implements JavaMigration {

    /** Taille des paquets lus et des lots d'écritures. */
    public static final int BATCH = 1000;

    @Override
    public MigrationVersion getVersion() {
        return MigrationVersion.fromVersion("13");
    }

    @Override
    public String getDescription() {
        return "colonnes du journal";
    }

    @Override
    public Integer getChecksum() {
        return null;
    }

    @Override
    public boolean canExecuteInTransaction() {
        return true;
    }

    @Override
    public void migrate(Context context) throws Exception {
        Connection connection = context.getConnection();
        try (Statement alter = connection.createStatement()) {
            alter.execute("ALTER TABLE group_ops ADD COLUMN op_type text, ADD COLUMN targets uuid[]");
        }
        try (Statement select = connection.createStatement();
                PreparedStatement update = connection.prepareStatement(
                        "UPDATE group_ops SET op_type = ?, targets = ? WHERE conversation_id = ? AND seq = ?")) {
            select.setFetchSize(BATCH);
            fill(connection, select.executeQuery("SELECT conversation_id, seq, op_bytes FROM group_ops"), update);
        }
        try (Statement constrain = connection.createStatement()) {
            constrain.execute("ALTER TABLE group_ops ALTER COLUMN op_type SET NOT NULL, ALTER COLUMN targets SET NOT"
                    + " NULL, ADD CONSTRAINT group_ops_op_type CHECK (op_type IN ('CREATE', 'ADD', 'REMOVE', 'LEAVE',"
                    + " 'RENAME'))");
        }
    }

    private static void fill(Connection connection, ResultSet rows, PreparedStatement update) throws SQLException {
        try (rows) {
            int pending = 0;
            while (rows.next()) {
                GroupOp op = GroupOp.decode(rows.getBytes(3));
                update.setString(1, op.type().name());
                update.setArray(
                        2,
                        connection.createArrayOf(
                                "uuid", op.targets().stream().map(UserId::value).toArray(UUID[]::new)));
                update.setObject(3, rows.getObject(1, UUID.class));
                update.setLong(4, rows.getLong(2));
                update.addBatch();
                if (++pending == BATCH) {
                    update.executeBatch();
                    pending = 0;
                }
            }
            update.executeBatch();
        }
    }
}
