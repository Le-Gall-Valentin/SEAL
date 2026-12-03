package fr.vlegall.archfixture.pki.application.port.in;

/** Témoin du port qui fait signer un jeton d'horodatage par l'Autorité (NR-03). */
public interface StampMessageUseCase {
    String stamp(String message);
}
