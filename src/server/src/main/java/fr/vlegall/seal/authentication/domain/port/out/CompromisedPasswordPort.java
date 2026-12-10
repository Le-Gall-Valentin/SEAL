package fr.vlegall.seal.authentication.domain.port.out;

import fr.vlegall.seal.authentication.domain.model.Password;

/** AUTH-12 : le mot de passe a-t-il fuité ? Seuls 5 caractères de son SHA-1 quittent le serveur (k-anonymat). */
public interface CompromisedPasswordPort {

    /** Vrai s'il a fuité ; faux s'il n'a pas fuité, ou si le service ne répond pas à temps (ADR 0055). */
    boolean isCompromised(Password password);
}
