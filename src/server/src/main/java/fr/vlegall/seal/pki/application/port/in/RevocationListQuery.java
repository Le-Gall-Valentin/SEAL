package fr.vlegall.seal.pki.application.port.in;

/** KEY-13 : la liste de révocation du moment, signée, valable une heure (lue par le contrôleur de {@code pki}). */
public interface RevocationListQuery {

    SignedRevocationList current();
}
