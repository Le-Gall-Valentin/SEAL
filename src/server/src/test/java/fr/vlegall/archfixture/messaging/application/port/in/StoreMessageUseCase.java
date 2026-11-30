package fr.vlegall.archfixture.messaging.application.port.in;

/** Port témoin de messaging : il fait confiance à son appelant, qui a vérifié l'appartenance. */
public interface StoreMessageUseCase {
    boolean store(String envelope, long serverSeq);
}
