package fr.vlegall.seal.identity.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.Unicode;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.application.port.in.DeleteAccountUseCase;
import fr.vlegall.seal.identity.domain.model.AccountDeletion;
import fr.vlegall.seal.identity.domain.model.Username;
import fr.vlegall.seal.identity.domain.port.out.AccountErasurePort;
import fr.vlegall.seal.identity.domain.port.out.EmailCodeRepository;
import fr.vlegall.seal.identity.domain.port.out.GroupMembershipPort;
import fr.vlegall.seal.identity.domain.port.out.SecurityEventPort;
import fr.vlegall.seal.identity.domain.port.out.SudoModePort;
import fr.vlegall.seal.identity.domain.port.out.UserRepository;
import java.time.Clock;
import java.util.List;
import java.util.Optional;
import org.springframework.transaction.annotation.Transactional;

/**
 * ACC-07, ADR 0055 (décisions 9 et 10). Une seule transaction : le compte passe en {@code DELETED} (identifiant
 * réservé, adresse libérée, nom affiché effacé : SEC-24, ADR 0057 décision 14), et chaque contexte efface ce qu'il en
 * garde — mot de passe, liaisons OAuth, TOTP, codes de secours, sous-clés, coffre, certificat révoqué au motif 5,
 * amitiés, invitations, blocages. Tout ou rien : un refus ou une erreur n'efface rien. Les messages envoyés restent,
 * chiffrés. Les sessions se ferment après la validation.
 */
@ApplicationService
public class DeleteAccountHandler implements DeleteAccountUseCase {

    private final SudoModePort sudo;
    private final UserRepository users;
    private final EmailCodeRepository codes;
    private final GroupMembershipPort groups;
    private final List<AccountErasurePort> erasures;
    private final SecurityEventPort journal;
    private final Clock clock;

    public DeleteAccountHandler(
            SudoModePort sudo,
            UserRepository users,
            EmailCodeRepository codes,
            GroupMembershipPort groups,
            List<AccountErasurePort> erasures,
            SecurityEventPort journal,
            Clock clock) {
        this.sudo = sudo;
        this.users = users;
        this.codes = codes;
        this.groups = groups;
        this.erasures = List.copyOf(erasures);
        this.journal = journal;
        this.clock = clock;
    }

    /**
     * Le mode sudo d'abord (SEC-03), puis le verrou du compte : deux suppressions concurrentes se suivent, et la seconde
     * le trouve supprimé. L'identifiant ressaisi est comparé après NFC et passage en minuscules.
     */
    @Override
    @Transactional
    public AccountDeletion terminate(UserId user, String typedUsername) {
        sudo.require();
        Optional<Username> username = users.lockForErasure(user);
        if (username.isEmpty()) {
            throw new SealException(ErrorCode.UNAUTHENTICATED);
        }
        if (!username.get().value().equals(Unicode.lowerCase(Unicode.nfc(typedUsername)))) {
            return new AccountDeletion.WrongUsername();
        }
        if (groups.activeInGroup(user)) {
            return new AccountDeletion.ActiveGroupMember();
        }
        erasures.forEach(erasure -> erasure.wipe(user));
        codes.forgetAll(user);
        users.markDeleted(user, clock.instant());
        journal.accountDeleted(user);
        return new AccountDeletion.Deleted();
    }
}
