package fr.vlegall.seal.messaging.domain.port.out;

import fr.vlegall.seal.common.UserId;

/** ACC-06, NR-04 : la préférence « accusés de lecture » du compte, demandée au contexte {@code identity}. */
@FunctionalInterface
public interface ReadReceiptPolicyPort {

    boolean sendsReadReceipts(UserId user);
}
