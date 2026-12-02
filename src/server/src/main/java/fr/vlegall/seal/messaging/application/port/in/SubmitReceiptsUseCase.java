package fr.vlegall.seal.messaging.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import java.util.List;

/**
 * NR-04, NR-05 : vérifie, stocke et relaie à l'émetteur un lot de 1 à 50 accusés de {@code recipient} (ADR 0049,
 * décision 10). Tout le lot est refusé au premier accusé invalide, par une erreur de la section 14.6 ; un doublon est
 * ignoré sans erreur. Appelé par la trame {@code receipt.send} de ce contexte.
 */
public interface SubmitReceiptsUseCase {

    void submit(UserId recipient, List<SignedReceipt> receipts);
}
