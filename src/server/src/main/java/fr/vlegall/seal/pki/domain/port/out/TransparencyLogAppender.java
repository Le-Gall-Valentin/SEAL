package fr.vlegall.seal.pki.domain.port.out;

import java.time.Instant;

/** KEY-15, ADR 0059 : ajout au journal de transparence, contigu et en ajout seul (V18). */
public interface TransparencyLogAppender {

    /** Ajoute la feuille d'un certificat à la fin du journal, dans la transaction qui l'émet ; rend son index. */
    long record(byte[] serial, byte[] leafHash, Instant at);
}
