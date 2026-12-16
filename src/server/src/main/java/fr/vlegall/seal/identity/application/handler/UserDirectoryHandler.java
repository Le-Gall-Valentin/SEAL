package fr.vlegall.seal.identity.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.application.port.in.UserDirectoryQuery;
import fr.vlegall.seal.identity.domain.model.Account;
import fr.vlegall.seal.identity.domain.model.AccountStatus;
import fr.vlegall.seal.identity.domain.model.InvitationPolicy;
import fr.vlegall.seal.identity.domain.model.Username;
import fr.vlegall.seal.identity.domain.port.out.PrivacyRepository;
import fr.vlegall.seal.identity.domain.port.out.UserRepository;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class UserDirectoryHandler implements UserDirectoryQuery {

    private final UserRepository users;
    private final PrivacyRepository privacy;

    public UserDirectoryHandler(UserRepository users, PrivacyRepository privacy) {
        this.users = users;
        this.privacy = privacy;
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<Profile> findActiveByUsername(String username) {
        return Username.tryParse(username).flatMap(users::findActiveByUsername).map(UserDirectoryHandler::profileOf);
    }

    @Override
    @Transactional(readOnly = true)
    public List<Profile> activeProfiles(Collection<UserId> requested) {
        List<UserId> distinct = requested.stream().distinct().toList();
        Map<UserId, Account> found =
                users.findAll(distinct).stream().collect(Collectors.toMap(Account::id, Function.identity()));
        return distinct.stream()
                .map(found::get)
                .filter(Objects::nonNull)
                .filter(Account::isActive)
                .map(UserDirectoryHandler::profileOf)
                .toList();
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean lockActive(UserId user) {
        return users.lockActive(user);
    }

    @Override
    @Transactional(readOnly = true)
    public boolean acceptsInvitations(UserId user) {
        return privacy.privacy(user).invitationPolicy() == InvitationPolicy.EVERYONE;
    }

    @Override
    @Transactional(readOnly = true)
    public boolean sendsReadReceipts(UserId user) {
        return privacy.privacy(user).readReceipts();
    }

    @Override
    @Transactional(readOnly = true)
    public boolean sendsTypingIndicators(UserId user) {
        return privacy.privacy(user).typingIndicators();
    }

    private static Profile profileOf(Account account) {
        return new ActiveProfile(
                account.id(),
                account.username().value(),
                Objects.requireNonNull(account.displayName(), "nom affiché d'un compte actif")
                        .value());
    }

    private record ActiveProfile(UserId user, String username, String displayName) implements Profile {}

    @Override
    @Transactional(readOnly = true)
    public Set<UserId> closedAmong(Collection<UserId> requested) {
        return users.findAll(requested.stream().distinct().toList()).stream()
                .filter(account -> account.status() == AccountStatus.DELETED)
                .map(Account::id)
                .collect(Collectors.toUnmodifiableSet());
    }
}
