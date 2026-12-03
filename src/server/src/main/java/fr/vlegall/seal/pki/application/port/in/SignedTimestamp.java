package fr.vlegall.seal.pki.application.port.in;

/** NR-03 : octets canoniques du jeton d'horodatage et signature de l'Autorité (PROTOCOL.md, section 8). */
public interface SignedTimestamp {

    byte[] token();

    byte[] signature();
}
