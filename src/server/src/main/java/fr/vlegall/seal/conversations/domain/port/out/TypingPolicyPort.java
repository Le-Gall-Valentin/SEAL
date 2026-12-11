package fr.vlegall.seal.conversations.domain.port.out;

import fr.vlegall.seal.common.UserId;

/** CNV-09, ACC-06 : la préférence « indicateur de frappe » du compte (contexte {@code identity}). */
@FunctionalInterface
public interface TypingPolicyPort {

    boolean sendsTypingIndicators(UserId user);
}
