package fr.vlegall.seal.messaging.infrastructure.identity;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.application.port.in.UserDirectoryQuery;
import fr.vlegall.seal.messaging.domain.port.out.ReadReceiptPolicyPort;
import org.springframework.stereotype.Component;

/** ACC-06, NR-04 : préférence « accusés de lecture », lue par le port d'entrée de {@code identity}. */
@Component
public class ReadReceiptPolicyAdapter implements ReadReceiptPolicyPort {

    private final UserDirectoryQuery directory;

    public ReadReceiptPolicyAdapter(UserDirectoryQuery directory) {
        this.directory = directory;
    }

    @Override
    public boolean sendsReadReceipts(UserId user) {
        return directory.sendsReadReceipts(user);
    }
}
