package fr.vlegall.seal.pki.application.port.in;

import fr.vlegall.seal.common.UserId;

/**
 * ACC-07, ADR 0055 (décision 9) : le compte est supprimé ; son certificat non révoqué l'est, au motif 5
 * (« cessationOfOperation »), dans la transaction de l'appelant. Demandé par le contexte {@code keys}.
 */
public interface RetireCertificateUseCase {

    void retire(UserId subject);
}
