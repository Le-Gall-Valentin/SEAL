package fr.vlegall.seal.conversations.infrastructure.identity;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.port.out.TypingPolicyPort;
import fr.vlegall.seal.identity.application.port.in.UserDirectoryQuery;
import org.springframework.stereotype.Component;

/** CNV-09, ACC-06 : préférence « indicateur de frappe », lue par le port d'entrée de {@code identity}. */
@Component
public class TypingPolicyAdapter implements TypingPolicyPort {

    private final UserDirectoryQuery directory;

    public TypingPolicyAdapter(UserDirectoryQuery directory) {
        this.directory = directory;
    }

    @Override
    public boolean sendsTypingIndicators(UserId user) {
        return directory.sendsTypingIndicators(user);
    }
}
