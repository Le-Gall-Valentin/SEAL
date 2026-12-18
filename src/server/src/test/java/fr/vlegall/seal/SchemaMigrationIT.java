package fr.vlegall.seal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.GroupOp;
import fr.vlegall.seal.conversations.domain.model.GroupOpType;
import fr.vlegall.seal.conversations.infrastructure.persistence.migration.GroupOpColumnsMigration;
import fr.vlegall.seal.pki.domain.model.MerkleTree;
import fr.vlegall.seal.support.SealIntegrationTest;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Les migrations V1 à V18 (schéma de la section 13 du CDC, tables par contexte, rôle limité) s'appliquent sur
 * PostgreSQL 18.
 */
@SealIntegrationTest
@Transactional
class SchemaMigrationIT {

    @Autowired
    private Flyway flyway;

    @Autowired
    private JdbcTemplate jdbc;

    /** DATA-05 : créer et supprimer une base relève du propriétaire, jamais de seal_app. */
    @Autowired
    private TestcontainersConfiguration.OwnerJdbc owners;

    private JdbcTemplate owner() {
        return new JdbcTemplate(owners.dataSource());
    }

    private UUID insertUser(String username) {
        return jdbc.queryForObject(
                "INSERT INTO users (username, display_name) VALUES (?, ?) RETURNING id", UUID.class, username, "Nom");
    }

    private UUID insertUser(String username, String email, String status) {
        return jdbc.queryForObject(
                "INSERT INTO users (username, display_name, email, status) VALUES (?, 'Nom', ?, ?) RETURNING id",
                UUID.class,
                username,
                email,
                status);
    }

    private List<String> columnsOf(String table) {
        return jdbc.queryForList(
                "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ? "
                        + "ORDER BY ordinal_position",
                String.class,
                table);
    }

    @Test
    @DisplayName("DATA-01 : le schéma vient des migrations Flyway V1 à V18, validées par Hibernate")
    void data01SchemaComesFromFlyway() {
        assertThat(flyway.info().current().getVersion().getVersion()).isEqualTo("18");
        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' "
                                + "AND table_name IN ('users', 'messages', 'spring_session', 'spring_session_attributes')",
                        Integer.class))
                .isEqualTo(4);
    }

    @Test
    @DisplayName("DATA-03 : les identifiants serveur sont des UUIDv7 natifs de PostgreSQL 18")
    void data03ServerIdentifiersAreUuidV7() {
        UUID id = insertUser("alice");

        assertThat(id.version()).isEqualTo(7);
    }

    @Test
    @DisplayName("AUTH-03 : le déclencheur PostgreSQL rejette toute modification de l'identifiant")
    void auth03UsernameCannotBeUpdated() {
        UUID id = insertUser("bob");

        assertThatThrownBy(() -> jdbc.update("UPDATE users SET username = 'robert' WHERE id = ?", id))
                .isInstanceOf(DataAccessException.class)
                .hasMessageContaining("username is immutable");
    }

    @Test
    @DisplayName("AUTH-01 : la base refuse un identifiant hors du format imposé")
    void auth01DatabaseRejectsAnInvalidUsername() {
        assertThatThrownBy(() -> insertUser("Not.Valid"))
                .isInstanceOf(DataAccessException.class)
                .hasMessageContaining("users_username_check");
    }

    @Test
    @DisplayName("DATA-01 : chaque contexte possède ses tables, avec les colonnes de la section 13 (ADR 0009)")
    void data01EachContextOwnsItsTables() {
        assertThat(columnsOf("users"))
                .containsExactly(
                        "id",
                        "username",
                        "display_name",
                        "email",
                        "email_verified_at",
                        "status",
                        "created_at",
                        "deleted_at");
        assertThat(columnsOf("email_codes"))
                .containsExactly(
                        "id", "user_id", "purpose", "code_hash", "target", "attempts", "expires_at", "consumed_at");
        assertThat(columnsOf("user_credentials")).containsExactly("user_id", "password_hash", "version");
        assertThat(columnsOf("password_reset_tokens"))
                .containsExactly("id", "user_id", "token_hash", "expires_at", "consumed_at");
        assertThat(columnsOf("totp_factors"))
                .containsExactly("user_id", "secret_enc", "enabled_at", "last_step", "pending_lineage", "pending_at");
        assertThat(columnsOf("key_challenges"))
                .containsExactly("id", "user_id", "challenge_hash", "expires_at", "consumed_at");
        assertThat(columnsOf("one_time_codes")).isEmpty();
    }

    @Test
    @DisplayName("AUTH-15 : plusieurs comptes en attente partagent une adresse, un seul compte actif la possède")
    void auth15OnlyAnActiveAccountOwnsItsAddress() {
        insertUser("alice", "Alice@Exemple.ca", "PENDING_EMAIL");
        insertUser("alice2", "alice@exemple.ca", "PENDING_EMAIL");
        insertUser("alice3", "alice@exemple.ca", "ACTIVE");

        assertThatThrownBy(() -> insertUser("alice4", "ALICE@exemple.ca", "ACTIVE"))
                .isInstanceOf(DataAccessException.class)
                .hasMessageContaining("users_verified_email");
    }

    @Test
    @DisplayName("AUTH-14 : la base refuse un code de courriel d'un autre usage que la vérification ou le changement")
    void auth14EmailCodesOnlyServeTheEmail() {
        UUID id = insertUser("carol");

        assertThatThrownBy(() -> jdbc.update(
                        "INSERT INTO email_codes (user_id, purpose, code_hash, expires_at) "
                                + "VALUES (?, 'RESET_PASSWORD', '\\x00', now())",
                        id))
                .isInstanceOf(DataAccessException.class)
                .hasMessageContaining("email_codes_purpose_check");
    }

    /**
     * La V2 recopie les secrets et les codes que la V1 rangeait dans {@code users} et {@code one_time_codes}. Le test
     * migre une base neuve jusqu'à la V1, y écrit, puis la migre jusqu'à la V2.
     */
    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @DisplayName("DATA-01 : la V2 recopie dans les tables des contextes les secrets et les codes de la V1 (ADR 0009)")
    void data01VersionTwoCopiesTheVersionOneData() {
        owner().execute("DROP DATABASE IF EXISTS seal_upgrade");
        owner().execute("CREATE DATABASE seal_upgrade");
        DriverManagerDataSource main = owners.dataSource();
        DriverManagerDataSource upgrade = new DriverManagerDataSource(
                main.getUrl().replaceFirst("/[^/?]+(\\?|$)", "/seal_upgrade$1"),
                main.getUsername(),
                main.getPassword());
        try {
            Flyway.configure()
                    .dataSource(upgrade)
                    .locations("classpath:db/migration")
                    .target("1")
                    .load()
                    .migrate();
            JdbcTemplate v1 = new JdbcTemplate(upgrade);
            UUID user = v1.queryForObject(
                    "INSERT INTO users (username, display_name, email, password_hash, totp_secret_enc, totp_enabled_at,"
                            + " totp_last_step) VALUES ('dave', 'Dave', 'dave@exemple.ca', '{argon2}h', '\\x0102',"
                            + " now(), 42) RETURNING id",
                    UUID.class);
            for (String purpose : List.of("VERIFY_EMAIL", "CHANGE_EMAIL", "RESET_PASSWORD", "KEY_CHALLENGE")) {
                v1.update(
                        "INSERT INTO one_time_codes (user_id, purpose, code_hash, target, attempts, expires_at) "
                                + "VALUES (?, ?, decode(md5(?), 'hex'), 'new@exemple.ca', 2, now())",
                        user,
                        purpose,
                        purpose);
            }

            Flyway.configure()
                    .dataSource(upgrade)
                    .locations("classpath:db/migration")
                    .load()
                    .migrate();

            assertThat(v1.queryForObject(
                            "SELECT password_hash FROM user_credentials WHERE user_id = ?", String.class, user))
                    .isEqualTo("{argon2}h");
            Map<String, Object> totp = v1.queryForMap("SELECT * FROM totp_factors WHERE user_id = ?", user);
            assertThat(totp.get("last_step")).isEqualTo(42L);
            assertThat(totp.get("enabled_at")).isNotNull();
            assertThat(v1.queryForList(
                            "SELECT purpose FROM email_codes WHERE user_id = ? AND attempts = 2 "
                                    + "AND target = 'new@exemple.ca' ORDER BY purpose",
                            String.class,
                            user))
                    .containsExactly("CHANGE_EMAIL", "VERIFY_EMAIL");
            assertThat(v1.queryForObject(
                            "SELECT count(*) FROM password_reset_tokens WHERE user_id = ?", Integer.class, user))
                    .isEqualTo(1);
            assertThat(v1.queryForObject("SELECT count(*) FROM key_challenges WHERE user_id = ?", Integer.class, user))
                    .isEqualTo(1);
        } finally {
            owner().execute("DROP DATABASE IF EXISTS seal_upgrade WITH (FORCE)");
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @DisplayName("AUTH-70 : la V3 vide les sessions, aucune ne portant de version du mot de passe (ADR 0023)")
    void auth70VersionThreeDropsTheSessionsOpenedBefore() {
        owner().execute("DROP DATABASE IF EXISTS seal_upgrade");
        owner().execute("CREATE DATABASE seal_upgrade");
        DriverManagerDataSource main = owners.dataSource();
        DriverManagerDataSource upgrade = new DriverManagerDataSource(
                main.getUrl().replaceFirst("/[^/?]+(\\?|$)", "/seal_upgrade$1"),
                main.getUsername(),
                main.getPassword());
        try {
            Flyway.configure()
                    .dataSource(upgrade)
                    .locations("classpath:db/migration")
                    .target("2")
                    .load()
                    .migrate();
            JdbcTemplate v2 = new JdbcTemplate(upgrade);
            UUID user = v2.queryForObject(
                    "INSERT INTO users (username, display_name, email) VALUES ('erin', 'Erin', 'erin@exemple.ca')"
                            + " RETURNING id",
                    UUID.class);
            v2.update("INSERT INTO user_credentials (user_id, password_hash) VALUES (?, '{argon2}h')", user);
            v2.update(
                    "INSERT INTO spring_session (primary_id, session_id, creation_time, last_access_time,"
                            + " max_inactive_interval, expiry_time, principal_name) VALUES ('p', 's', 0, 0, 1800, 9999999999999,"
                            + " ?)",
                    user.toString());
            v2.update("INSERT INTO spring_session_attributes VALUES ('p', 'SPRING_SECURITY_CONTEXT', '\\x00')");

            Flyway.configure()
                    .dataSource(upgrade)
                    .locations("classpath:db/migration")
                    .load()
                    .migrate();

            assertThat(v2.queryForObject("SELECT count(*) FROM spring_session", Integer.class))
                    .isZero();
            assertThat(v2.queryForObject("SELECT count(*) FROM spring_session_attributes", Integer.class))
                    .isZero();
            assertThat(v2.queryForObject("SELECT version FROM user_credentials WHERE user_id = ?", Long.class, user))
                    .isEqualTo(1L);
        } finally {
            owner().execute("DROP DATABASE IF EXISTS seal_upgrade WITH (FORCE)");
        }
    }

    @Test
    @DisplayName("ADR 0025, point 4 : la base garde au plus un certificat non révoqué par compte (V1), sans doublon")
    void adr0025OneUnrevokedCertificatePerAccount() {
        assertThat(jdbc.queryForList(
                        "SELECT indexdef FROM pg_indexes WHERE tablename = 'identity_certificates'"
                                + " AND indexdef LIKE 'CREATE UNIQUE INDEX%(user_id)%'",
                        String.class))
                .containsExactly("CREATE UNIQUE INDEX one_active_certificate ON public.identity_certificates"
                        + " USING btree (user_id) WHERE (revoked_at IS NULL)");
    }

    @Test
    @DisplayName("ADR 0025, point 8 : la base garde au plus un défi de preuve de possession par compte (V4)")
    void adr0025OneChallengePerAccount() {
        assertThat(jdbc.queryForObject(
                        "SELECT indexdef FROM pg_indexes WHERE indexname = 'key_challenges_user_id'", String.class))
                .isEqualTo("CREATE UNIQUE INDEX key_challenges_user_id ON public.key_challenges USING btree (user_id)");
    }

    @Test
    @DisplayName(
            "MSG-27, ADR 0043 (point 6) : senderSeq vaut au moins 1 et ne se répète pas par conversation et émetteur (V5)")
    void msg27SenderSeqIsUniquePerConversationAndSender() {
        assertThat(columnsOf("messages")).contains("sender_seq");
        assertThat(jdbc.queryForObject(
                        "SELECT indexdef FROM pg_indexes WHERE indexname = 'messages_sender_seq'", String.class))
                .isEqualTo("CREATE UNIQUE INDEX messages_sender_seq ON public.messages"
                        + " USING btree (conversation_id, sender_id, sender_seq)");
        assertThat(jdbc.queryForObject(
                        "SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'messages_sender_seq_check'",
                        String.class))
                .isEqualTo("CHECK ((sender_seq >= 1))");
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @DisplayName(
            "CNV-07, ADR 0057 (décision 11) : la V13 remplit le type et les cibles de chaque opération déjà gardée")
    void adr0057VersionThirteenFillsTheJournalColumns() {
        owner().execute("DROP DATABASE IF EXISTS seal_upgrade");
        owner().execute("CREATE DATABASE seal_upgrade");
        DriverManagerDataSource main = owners.dataSource();
        DriverManagerDataSource upgrade = new DriverManagerDataSource(
                main.getUrl().replaceFirst("/[^/?]+(\\?|$)", "/seal_upgrade$1"),
                main.getUsername(),
                main.getPassword());
        try {
            Flyway.configure()
                    .dataSource(upgrade)
                    .locations("classpath:db/migration")
                    .target("12")
                    .load()
                    .migrate();
            JdbcTemplate v12 = new JdbcTemplate(upgrade);
            UUID alice = v12.queryForObject(
                    "INSERT INTO users (username, display_name) VALUES ('alice', 'Alice') RETURNING id", UUID.class);
            UUID bob = v12.queryForObject(
                    "INSERT INTO users (username, display_name) VALUES ('bob', 'Bob') RETURNING id", UUID.class);
            UUID carol = v12.queryForObject(
                    "INSERT INTO users (username, display_name) VALUES ('carol', 'Carol') RETURNING id", UUID.class);
            UUID group = v12.queryForObject(
                    "INSERT INTO conversations (type, name, created_by) VALUES ('GROUP', 'G', ?) RETURNING id",
                    UUID.class,
                    alice);
            Instant at = Instant.parse("2026-12-16T10:00:00Z");
            GroupOp create = new GroupOp(
                    new ConversationId(group),
                    1,
                    new byte[GroupOp.HASH_BYTES],
                    new UserId(alice),
                    new byte[16],
                    GroupOpType.CREATE,
                    Stream.of(new UserId(alice), new UserId(bob), new UserId(carol))
                            .sorted(UserId.POSTGRES_ORDER)
                            .toList(),
                    "G",
                    at);
            GroupOp leave = new GroupOp(
                    new ConversationId(group),
                    2,
                    create.hash(),
                    new UserId(bob),
                    new byte[16],
                    GroupOpType.LEAVE,
                    List.of(),
                    "",
                    at);
            GroupOp remove = new GroupOp(
                    new ConversationId(group),
                    3,
                    leave.hash(),
                    new UserId(alice),
                    new byte[16],
                    GroupOpType.REMOVE,
                    List.of(new UserId(carol)),
                    "",
                    at);
            // Au-delà d'un lot de GroupOpColumnsMigration : un lot plein, puis le reste.
            List<GroupOp> ops = new ArrayList<>(List.of(create, leave, remove));
            for (int seq = 4; seq <= 3 + GroupOpColumnsMigration.BATCH; seq++) {
                ops.add(new GroupOp(
                        new ConversationId(group),
                        seq,
                        ops.getLast().hash(),
                        new UserId(alice),
                        new byte[16],
                        GroupOpType.RENAME,
                        List.of(),
                        "G" + seq,
                        at));
            }
            for (GroupOp op : ops) {
                v12.update(
                        "INSERT INTO group_ops (conversation_id, seq, op_bytes, op_hash, signature, actor_id)"
                                + " VALUES (?, ?, ?, ?, ?, ?)",
                        group,
                        op.seq(),
                        op.encode(),
                        op.hash(),
                        new byte[64],
                        op.actor().value());
            }

            Flyway.configure()
                    .dataSource(upgrade)
                    .locations("classpath:db/migration")
                    .javaMigrations(new GroupOpColumnsMigration())
                    .target("13")
                    .load()
                    .migrate();

            assertThat(v12.queryForList(
                            "SELECT op_type FROM group_ops WHERE conversation_id = ? AND seq <= 3 ORDER BY seq",
                            String.class,
                            group))
                    .containsExactly("CREATE", "LEAVE", "REMOVE");
            assertThat(v12.queryForObject(
                            "SELECT count(*) FROM group_ops WHERE conversation_id = ? AND op_type = 'RENAME'",
                            Integer.class,
                            group))
                    .isEqualTo(GroupOpColumnsMigration.BATCH);
            assertThat(v12.query(
                            "SELECT targets FROM group_ops WHERE conversation_id = ? AND seq <= 3 ORDER BY seq",
                            (row, index) -> List.of((UUID[]) row.getArray(1).getArray()),
                            group))
                    .containsExactly(
                            create.targets().stream().map(UserId::value).toList(), List.of(), List.of(carol));
            assertThat(v12.queryForObject(
                            "SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'group_ops_op_type'",
                            String.class))
                    .contains("CREATE", "ADD", "REMOVE", "LEAVE", "RENAME");
            assertThat(v12.queryForObject(
                            "SELECT count(*) FROM information_schema.columns WHERE table_name = 'group_ops'"
                                    + " AND column_name IN ('op_type', 'targets') AND is_nullable = 'NO'",
                            Integer.class))
                    .isEqualTo(2);
        } finally {
            owner().execute("DROP DATABASE IF EXISTS seal_upgrade WITH (FORCE)");
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @DisplayName("KEY-15, ADR 0059 : la V18 journalise les certificats déjà émis, dans l'ordre d'émission, sans trou")
    void key15VersionEighteenLogsExistingCertificates() {
        owner().execute("DROP DATABASE IF EXISTS seal_upgrade");
        owner().execute("CREATE DATABASE seal_upgrade");
        DriverManagerDataSource main = owners.dataSource();
        DriverManagerDataSource upgrade = new DriverManagerDataSource(
                main.getUrl().replaceFirst("/[^/?]+(\\?|$)", "/seal_upgrade$1"),
                main.getUsername(),
                main.getPassword());
        try {
            Flyway.configure()
                    .dataSource(upgrade)
                    .locations("classpath:db/migration")
                    .javaMigrations(new GroupOpColumnsMigration())
                    .target("17")
                    .load()
                    .migrate();
            JdbcTemplate v17 = new JdbcTemplate(upgrade);
            UUID alice = v17.queryForObject(
                    "INSERT INTO users (username, display_name) VALUES ('alice', 'Alice') RETURNING id", UUID.class);
            UUID bob = v17.queryForObject(
                    "INSERT INTO users (username, display_name) VALUES ('bob', 'Bob') RETURNING id", UUID.class);
            // Émis le 2, puis le 1 (révoqué), puis deux le 3 : l'ordre suit not_before, puis le numéro de série.
            Object[][] certificates = {
                {new byte[] {9}, bob, "2026-12-02T00:00:00Z", null},
                {new byte[] {8}, alice, "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z"},
                {new byte[] {7}, alice, "2026-12-03T00:00:00Z", null},
                {new byte[] {5}, bob, "2026-12-03T00:00:00Z", "2026-12-04T00:00:00Z"},
            };
            for (Object[] row : certificates) {
                byte[] serial = (byte[]) row[0];
                Timestamp notBefore = Timestamp.from(Instant.parse((String) row[2]));
                v17.update(
                        "INSERT INTO identity_certificates (serial, user_id, ik_public, not_before, not_after,"
                                + " cert_bytes, signature, revoked_at, revocation_reason) VALUES (?, ?, ?, ?, ?, ?, ?,"
                                + " ?, ?)",
                        serial,
                        row[1],
                        new byte[32],
                        notBefore,
                        notBefore,
                        new byte[] {serial[0], 42},
                        new byte[64],
                        row[3] == null ? null : Timestamp.from(Instant.parse((String) row[3])),
                        row[3] == null ? null : 4);
            }

            Flyway.configure()
                    .dataSource(upgrade)
                    .locations("classpath:db/migration")
                    .javaMigrations(new GroupOpColumnsMigration())
                    .target("18")
                    .load()
                    .migrate();

            List<Map<String, Object>> log =
                    v17.queryForList("SELECT leaf_index, serial, leaf_hash FROM transparency_log ORDER BY leaf_index");
            assertThat(log).extracting(row -> row.get("leaf_index")).containsExactly(0L, 1L, 2L, 3L);
            assertThat(log)
                    .extracting(row -> ((byte[]) row.get("serial"))[0])
                    .containsExactly((byte) 8, (byte) 9, (byte) 5, (byte) 7);
            for (Map<String, Object> row : log) {
                byte serial = ((byte[]) row.get("serial"))[0];
                assertThat((byte[]) row.get("leaf_hash")).isEqualTo(MerkleTree.leafHash(new byte[] {serial, 42}));
            }
        } finally {
            owner().execute("DROP DATABASE IF EXISTS seal_upgrade WITH (FORCE)");
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @DisplayName(
            "SEC-24, ADR 0057 (décisions 14 et 15) : la V16 efface le nom des comptes déjà supprimés, garde celui des"
                    + " autres, et refuse un compte non supprimé sans nom")
    void sec24VersionSixteenErasesDisplayNamesOfDeletedAccounts() {
        owner().execute("DROP DATABASE IF EXISTS seal_upgrade");
        owner().execute("CREATE DATABASE seal_upgrade");
        DriverManagerDataSource main = owners.dataSource();
        DriverManagerDataSource upgrade = new DriverManagerDataSource(
                main.getUrl().replaceFirst("/[^/?]+(\\?|$)", "/seal_upgrade$1"),
                main.getUsername(),
                main.getPassword());
        try {
            Flyway.configure()
                    .dataSource(upgrade)
                    .locations("classpath:db/migration")
                    .javaMigrations(new GroupOpColumnsMigration())
                    .target("15")
                    .load()
                    .migrate();
            JdbcTemplate v15 = new JdbcTemplate(upgrade);
            UUID gone = v15.queryForObject(
                    "INSERT INTO users (username, display_name, status, deleted_at)"
                            + " VALUES ('parti', 'Paul Parti', 'DELETED', now()) RETURNING id",
                    UUID.class);
            UUID active = v15.queryForObject(
                    "INSERT INTO users (username, display_name, status) VALUES ('reste', 'Rose Reste', 'ACTIVE')"
                            + " RETURNING id",
                    UUID.class);

            Flyway.configure()
                    .dataSource(upgrade)
                    .locations("classpath:db/migration")
                    .javaMigrations(new GroupOpColumnsMigration())
                    .target("16")
                    .load()
                    .migrate();

            assertThat(v15.queryForObject("SELECT display_name FROM users WHERE id = ?", String.class, gone))
                    .isNull();
            assertThat(v15.queryForObject("SELECT display_name FROM users WHERE id = ?", String.class, active))
                    .isEqualTo("Rose Reste");
            assertThatThrownBy(() -> v15.update("UPDATE users SET display_name = NULL WHERE id = ?", active))
                    .isInstanceOf(DataAccessException.class)
                    .hasMessageContaining("users_display_name_until_deleted");
        } finally {
            owner().execute("DROP DATABASE IF EXISTS seal_upgrade WITH (FORCE)");
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @DisplayName("ADR 0046 (point 4) : la V5 reprend chaque appartenance, présente ou passée, en période")
    void adr0046VersionFiveCopiesMembershipPeriods() {
        owner().execute("DROP DATABASE IF EXISTS seal_upgrade");
        owner().execute("CREATE DATABASE seal_upgrade");
        DriverManagerDataSource main = owners.dataSource();
        DriverManagerDataSource upgrade = new DriverManagerDataSource(
                main.getUrl().replaceFirst("/[^/?]+(\\?|$)", "/seal_upgrade$1"),
                main.getUsername(),
                main.getPassword());
        try {
            Flyway.configure()
                    .dataSource(upgrade)
                    .locations("classpath:db/migration")
                    .target("4")
                    .load()
                    .migrate();
            JdbcTemplate v4 = new JdbcTemplate(upgrade);
            UUID alice = v4.queryForObject(
                    "INSERT INTO users (username, display_name) VALUES ('alice', 'Alice') RETURNING id", UUID.class);
            UUID bob = v4.queryForObject(
                    "INSERT INTO users (username, display_name) VALUES ('bob', 'Bob') RETURNING id", UUID.class);
            UUID group = v4.queryForObject(
                    "INSERT INTO conversations (type, name, created_by, last_server_seq) VALUES ('GROUP', 'G', ?, 9)"
                            + " RETURNING id",
                    UUID.class,
                    alice);
            v4.update(
                    "INSERT INTO conversation_members (conversation_id, user_id, role, joined_seq) VALUES (?, ?, 'ADMIN', 0)",
                    group,
                    alice);
            v4.update(
                    "INSERT INTO conversation_members (conversation_id, user_id, joined_seq, left_at, left_seq)"
                            + " VALUES (?, ?, 3, now(), 7)",
                    group,
                    bob);

            Flyway.configure()
                    .dataSource(upgrade)
                    .locations("classpath:db/migration")
                    .target("5")
                    .load()
                    .migrate();

            assertThat(v4.queryForList(
                            "SELECT user_id::text || ':' || joined_seq || ':' || coalesce(left_seq::text, '-')"
                                    + " FROM membership_periods WHERE conversation_id = ? ORDER BY joined_seq",
                            String.class,
                            group))
                    .containsExactly(alice + ":0:-", bob + ":3:7");
        } finally {
            owner().execute("DROP DATABASE IF EXISTS seal_upgrade WITH (FORCE)");
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @DisplayName("GRP-10, ADR 0051 (décision 7) : la V8 supprime les groupes sans CREATE signé, en cascade ; un groupe"
            + " journalisé et les directes restent")
    void grp10VersionEightDropsGroupsWithoutJournal() {
        owner().execute("DROP DATABASE IF EXISTS seal_upgrade");
        owner().execute("CREATE DATABASE seal_upgrade");
        DriverManagerDataSource main = owners.dataSource();
        DriverManagerDataSource upgrade = new DriverManagerDataSource(
                main.getUrl().replaceFirst("/[^/?]+(\\?|$)", "/seal_upgrade$1"),
                main.getUsername(),
                main.getPassword());
        try {
            Flyway.configure()
                    .dataSource(upgrade)
                    .locations("classpath:db/migration")
                    .target("7")
                    .load()
                    .migrate();
            JdbcTemplate v7 = new JdbcTemplate(upgrade);
            UUID alice = v7.queryForObject(
                    "INSERT INTO users (username, display_name) VALUES ('alice', 'Alice') RETURNING id", UUID.class);
            UUID bob = v7.queryForObject(
                    "INSERT INTO users (username, display_name) VALUES ('bob', 'Bob') RETURNING id", UUID.class);
            String insertGroup =
                    "INSERT INTO conversations (type, name, created_by) VALUES ('GROUP', 'G', ?) RETURNING id";
            UUID unsigned = v7.queryForObject(insertGroup, UUID.class, alice);
            UUID signed = v7.queryForObject(insertGroup, UUID.class, alice);
            UUID direct = v7.queryForObject(
                    "INSERT INTO conversations (type, created_by, direct_key) VALUES ('DIRECT', ?, ?) RETURNING id",
                    UUID.class,
                    alice,
                    alice + ":" + bob);
            for (UUID conversation : List.of(unsigned, signed, direct)) {
                v7.update(
                        "INSERT INTO conversation_members (conversation_id, user_id, role, joined_seq) VALUES (?, ?, 'ADMIN', 0)",
                        conversation,
                        alice);
            }
            v7.update(
                    "INSERT INTO group_ops (conversation_id, seq, op_bytes, op_hash, signature, actor_id)"
                            + " VALUES (?, 1, '\\x00', '\\x00', '\\x00', ?)",
                    signed,
                    alice);

            Flyway.configure()
                    .dataSource(upgrade)
                    .locations("classpath:db/migration")
                    .target("8")
                    .load()
                    .migrate();

            assertThat(v7.queryForList("SELECT id FROM conversations", UUID.class))
                    .containsExactlyInAnyOrder(signed, direct);
            assertThat(v7.queryForObject(
                            "SELECT count(*) FROM conversation_members WHERE conversation_id = ?",
                            Long.class,
                            unsigned))
                    .isZero();
        } finally {
            owner().execute("DROP DATABASE IF EXISTS seal_upgrade WITH (FORCE)");
        }
    }

    @Test
    @DisplayName("FRD-10, ADR 0046 : les statistiques lisent l'index (conversation_id, server_received_at) (V5)")
    void frd10StatsIndex() {
        assertThat(jdbc.queryForObject(
                        "SELECT indexdef FROM pg_indexes WHERE indexname = 'messages_received'", String.class))
                .isEqualTo("CREATE INDEX messages_received ON public.messages"
                        + " USING btree (conversation_id, server_received_at)");
    }

    @Test
    @DisplayName("ADR 0046 (point 4) : une seule période ouverte par membre, garantie par la base (V5)")
    void adr0046OneOpenPeriodPerMember() {
        UUID alice = insertUser("periode_unique");
        UUID group = jdbc.queryForObject(
                "INSERT INTO conversations (type, name, created_by) VALUES ('GROUP', 'G', ?) RETURNING id",
                UUID.class,
                alice);
        jdbc.update(
                "INSERT INTO membership_periods (conversation_id, user_id, joined_seq) VALUES (?, ?, 0)", group, alice);

        assertThatThrownBy(() -> jdbc.update(
                        "INSERT INTO membership_periods (conversation_id, user_id, joined_seq) VALUES (?, ?, 3)",
                        group,
                        alice))
                .isInstanceOf(DataAccessException.class);
    }
}
