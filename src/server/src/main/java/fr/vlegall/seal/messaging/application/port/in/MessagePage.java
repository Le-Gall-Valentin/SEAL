package fr.vlegall.seal.messaging.application.port.in;

import java.util.List;
import java.util.OptionalLong;

/** CNV-05 : une page d'historique, triée par {@code serverSeq} croissant, et le curseur suivant (ADR 0046). */
public interface MessagePage {

    List<StoredMessage> items();

    /** Le curseur à repasser dans le même sens, vide à la fin. */
    OptionalLong next();
}
