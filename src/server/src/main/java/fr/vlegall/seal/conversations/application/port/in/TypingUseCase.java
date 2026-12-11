package fr.vlegall.seal.conversations.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;

/**
 * CNV-09, ADR 0056 (décision 7) : {@code typist} écrit dans {@code conversation}. Rien n'est relayé si sa préférence est
 * coupée, dans une directe sans amitié, ni plus d'une fois par 3 secondes ; un compte qui n'est pas membre actif reçoit
 * 404 (CNV-06).
 */
public interface TypingUseCase {

    void typing(UserId typist, ConversationId conversation);
}
