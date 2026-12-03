package fr.vlegall.archfixture.messaging.infrastructure.pki;

import fr.vlegall.archfixture.pki.application.port.in.StampMessageUseCase;

/** Permis : l'adaptateur de messaging fait horodater le message qu'il vient d'accepter. */
public class StampingAdapter {
    String stamp(StampMessageUseCase stamping, String message) {
        return stamping.stamp(message);
    }
}
