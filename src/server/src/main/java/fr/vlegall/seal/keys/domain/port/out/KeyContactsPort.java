package fr.vlegall.seal.keys.domain.port.out;

import fr.vlegall.seal.common.UserId;
import java.util.Set;

/**
 * KEY-34, ADR 0046 : les comptes à prévenir d'un changement de la clé de {@code owner} : ses amis (contexte {@code
 * friends}) et les membres actifs de ses conversations (contexte {@code conversations}). Chaque contexte en fournit une
 * part.
 */
@FunctionalInterface
public interface KeyContactsPort {

    Set<UserId> contactsOf(UserId owner);
}
