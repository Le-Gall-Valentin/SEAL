package fr.vlegall.seal.pki.application.port.in;

import fr.vlegall.seal.pki.domain.model.Crl;

/** KEY-13 : la liste de révocation et la signature de l'Autorité sur ses octets canoniques (PROTOCOL.md, section 9). */
public interface SignedRevocationList {

    Crl crl();

    byte[] signature();
}
