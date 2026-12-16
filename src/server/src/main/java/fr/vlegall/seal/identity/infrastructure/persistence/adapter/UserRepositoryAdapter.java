package fr.vlegall.seal.identity.infrastructure.persistence.adapter;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.Account;
import fr.vlegall.seal.identity.domain.model.AccountStatus;
import fr.vlegall.seal.identity.domain.model.DisplayName;
import fr.vlegall.seal.identity.domain.model.EmailAddress;
import fr.vlegall.seal.identity.domain.model.IdentityException;
import fr.vlegall.seal.identity.domain.model.Username;
import fr.vlegall.seal.identity.domain.port.out.UserRepository;
import fr.vlegall.seal.identity.infrastructure.persistence.entity.UserEntity;
import fr.vlegall.seal.identity.infrastructure.persistence.repository.UserJpaRepository;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * {@code users}. Les courriels se comparent en {@code citext} explicite : un paramètre texte ferait comparer en
 * {@code text}, en tenant compte de la casse (AUTH-15).
 */
@Component
public class UserRepositoryAdapter implements UserRepository {

    /** AUTH-02 : contrainte d'unicité de la colonne {@code username}, nommée par PostgreSQL. */
    static final String USERNAME_CONSTRAINT = "users_username_key";

    /** AUTH-15 : index partiel qui réserve une adresse au seul compte actif (ADR 0019). */
    static final String VERIFIED_EMAIL_INDEX = "users_verified_email";

    private final UserJpaRepository jpa;
    private final JdbcClient jdbc;

    public UserRepositoryAdapter(UserJpaRepository jpa, JdbcClient jdbc) {
        this.jpa = jpa;
        this.jdbc = jdbc;
    }

    @Override
    public UserId createPending(Username username, DisplayName displayName, EmailAddress email) {
        try {
            return new UserId(jdbc.sql("INSERT INTO users (username, display_name, email) "
                            + "VALUES (:username, :displayName, CAST(:email AS citext)) RETURNING id")
                    .param("username", username.value())
                    .param("displayName", displayName.value())
                    .param("email", email.value())
                    .query(UUID.class)
                    .single());
        } catch (DuplicateKeyException e) {
            if (SqlSupport.violates(e, USERNAME_CONSTRAINT)) {
                throw new IdentityException.UsernameTaken();
            }
            throw e;
        }
    }

    @Override
    public UserId createActive(Username username, DisplayName displayName, EmailAddress email, Instant verifiedAt) {
        try {
            return new UserId(jdbc.sql(
                            "INSERT INTO users (username, display_name, email, status, email_verified_at) "
                                    + "VALUES (:username, :displayName, CAST(:email AS citext), 'ACTIVE', :verifiedAt) RETURNING id")
                    .param("username", username.value())
                    .param("displayName", displayName.value())
                    .param("email", email.value())
                    .param("verifiedAt", SqlSupport.utc(verifiedAt))
                    .query(UUID.class)
                    .single());
        } catch (DuplicateKeyException e) {
            if (SqlSupport.violates(e, USERNAME_CONSTRAINT)) {
                throw new IdentityException.UsernameTaken();
            }
            if (SqlSupport.violates(e, VERIFIED_EMAIL_INDEX)) {
                throw new IdentityException.EmailInUse();
            }
            throw e;
        }
    }

    @Override
    public Optional<Account> findById(UserId id) {
        return jpa.findById(id.value()).map(UserRepositoryAdapter::toAccount);
    }

    @Override
    public List<Account> findAll(Collection<UserId> ids) {
        if (ids.isEmpty()) {
            return List.of();
        }
        return jpa.findAllById(ids.stream().map(UserId::value).toList()).stream()
                .map(UserRepositoryAdapter::toAccount)
                .toList();
    }

    @Override
    public Optional<Account> lockById(UserId id) {
        return jpa.findForUpdate(id.value()).map(UserRepositoryAdapter::toAccount);
    }

    @Override
    public void activate(UserId id, Instant verifiedAt) {
        try {
            SqlSupport.requireOneRow(
                    jdbc.sql("UPDATE users SET status = 'ACTIVE', email_verified_at = :verifiedAt "
                                    + "WHERE id = :id AND status = 'PENDING_EMAIL'")
                            .param("verifiedAt", SqlSupport.utc(verifiedAt))
                            .param("id", id.value())
                            .update(),
                    "activation du compte");
        } catch (DuplicateKeyException e) {
            if (SqlSupport.violates(e, VERIFIED_EMAIL_INDEX)) {
                throw new IdentityException.CodeExpired();
            }
            throw e;
        }
    }

    @Override
    public void changeEmail(UserId id, EmailAddress email) {
        SqlSupport.requireOneRow(
                jdbc.sql("UPDATE users SET email = CAST(:email AS citext) WHERE id = :id AND status = 'PENDING_EMAIL'")
                        .param("email", email.value())
                        .param("id", id.value())
                        .update(),
                "changement de l'adresse en attente");
    }

    @Override
    public void changeActiveEmail(UserId id, EmailAddress email, Instant verifiedAt) {
        try {
            SqlSupport.requireOneRow(
                    jdbc.sql("UPDATE users SET email = CAST(:email AS citext), email_verified_at = :verifiedAt "
                                    + "WHERE id = :id AND status = 'ACTIVE'")
                            .param("email", email.value())
                            .param("verifiedAt", SqlSupport.utc(verifiedAt))
                            .param("id", id.value())
                            .update(),
                    "changement du courriel d'un compte actif");
        } catch (DuplicateKeyException e) {
            if (SqlSupport.violates(e, VERIFIED_EMAIL_INDEX)) {
                throw new IdentityException.CodeExpired();
            }
            throw e;
        }
    }

    @Override
    public void changeDisplayName(UserId id, DisplayName displayName) {
        SqlSupport.requireOneRow(
                jdbc.sql("UPDATE users SET display_name = :displayName WHERE id = :id AND status = 'ACTIVE'")
                        .param("displayName", displayName.value())
                        .param("id", id.value())
                        .update(),
                "changement du nom affiché");
    }

    @Override
    public boolean activeAccountOwns(EmailAddress email) {
        return jdbc.sql(
                        "SELECT EXISTS (SELECT 1 FROM users WHERE email = CAST(:email AS citext) AND status = 'ACTIVE')")
                .param("email", email.value())
                .query(Boolean.class)
                .single();
    }

    @Override
    public Optional<Account> findActiveByUsername(Username username) {
        return jpa.findActiveByUsername(username.value()).map(UserRepositoryAdapter::toAccount);
    }

    @Override
    public Optional<UserId> findNotDeletedByUsername(Username username) {
        return jdbc.sql("SELECT id FROM users WHERE username = :username AND status <> 'DELETED'")
                .param("username", username.value())
                .query(UUID.class)
                .optional()
                .map(UserId::new);
    }

    @Override
    public Optional<UserId> findActiveByEmail(EmailAddress email) {
        return jdbc.sql("SELECT id FROM users WHERE email = CAST(:email AS citext) AND status = 'ACTIVE'")
                .param("email", email.value())
                .query(UUID.class)
                .optional()
                .map(UserId::new);
    }

    @Override
    public boolean exists(Username username) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM users WHERE username = :username)")
                .param("username", username.value())
                .query(Boolean.class)
                .single();
    }

    @Override
    public Set<String> takenAmong(Collection<Username> candidates) {
        if (candidates.isEmpty()) {
            return Set.of();
        }
        return new HashSet<>(jdbc.sql("SELECT username FROM users WHERE username IN (:usernames)")
                .param("usernames", candidates.stream().map(Username::value).toList())
                .query(String.class)
                .list());
    }

    static Account toAccount(UserEntity entity) {
        String email = entity.getEmail();
        String displayName = entity.getDisplayName();
        return new Account(
                new UserId(entity.getId()),
                new Username(entity.getUsername()),
                displayName == null ? null : new DisplayName(displayName),
                email == null ? null : new EmailAddress(email),
                AccountStatus.valueOf(entity.getStatus()));
    }

    @Override
    public Optional<Username> lockForErasure(UserId id) {
        return jdbc.sql("SELECT username FROM users WHERE id = :id AND status <> 'DELETED' FOR NO KEY UPDATE")
                .param("id", id.value())
                .query(String.class)
                .optional()
                .map(Username::parse);
    }

    @Override
    public boolean lockActive(UserId id) {
        return jdbc.sql("SELECT id FROM users WHERE id = :id AND status = 'ACTIVE' FOR SHARE")
                .param("id", id.value())
                .query(UUID.class)
                .optional()
                .isPresent();
    }

    @Override
    public void markDeleted(UserId id, Instant deletedAt) {
        SqlSupport.requireOneRow(
                jdbc.sql(
                                "UPDATE users SET status = 'DELETED', email = NULL, display_name = NULL, deleted_at = :deletedAt"
                                        + " WHERE id = :id")
                        .param("deletedAt", Timestamp.from(deletedAt))
                        .param("id", id.value())
                        .update(),
                "compte à supprimer introuvable");
    }
}
