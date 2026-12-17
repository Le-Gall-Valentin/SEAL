package fr.vlegall.seal.pki.domain.port.out;

import java.time.Instant;
import java.util.List;
import java.util.OptionalLong;

/** KEY-15, ADR 0059 : le journal de transparence, contigu et en ajout seul (V18). */
public interface TransparencyLog {

    /** Ajoute la feuille d'un certificat à la fin du journal, dans la transaction qui l'émet ; rend son index. */
    long record(byte[] serial, byte[] leafHash, Instant at);

    /** Les empreintes des {@code size} premières feuilles, dans l'ordre des index. */
    List<byte[]> leaves(long size);

    /** Le nombre de feuilles. */
    long size();

    /** L'index de la feuille d'un certificat, s'il est au journal. */
    OptionalLong indexOf(byte[] serial);
}
