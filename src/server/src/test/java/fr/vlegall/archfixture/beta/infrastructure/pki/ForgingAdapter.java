package fr.vlegall.archfixture.beta.infrastructure.pki;

import fr.vlegall.archfixture.pki.application.port.in.StampMessageUseCase;

/** Interdit : un autre contexte ferait signer par l'Autorité un jeton de son choix. */
public class ForgingAdapter {
    String forge(StampMessageUseCase stamping) {
        return stamping.stamp("forged");
    }
}
