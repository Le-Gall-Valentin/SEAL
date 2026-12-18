package fr.vlegall.seal.pki.domain.port.out;

import java.util.List;
import java.util.OptionalLong;

/**
 * KEY-15, ADR 0059 (décision 12) : lecture du journal de transparence. Un journal qui n'est pas contigu (une ligne
 * retirée en base) lève {@link IllegalStateException} : rien n'est signé ni prouvé sur un journal altéré.
 */
public interface TransparencyLogReader {

    /** Les empreintes des {@code size} premières feuilles, dans l'ordre des index. */
    List<byte[]> leaves(long size);

    /** Le nombre de feuilles. */
    long size();

    /** L'index de la feuille d'un certificat, s'il est au journal. */
    OptionalLong indexOf(byte[] serial);
}
