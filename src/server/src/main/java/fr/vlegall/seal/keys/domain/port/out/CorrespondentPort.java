package fr.vlegall.seal.keys.domain.port.out;

import fr.vlegall.seal.common.UserId;

/**
 * Qui peut lire un certificat par numéro de série, pour vérifier un historique (contexte {@code conversations}) ; les
 * clés qui servent à chiffrer gardent la règle d'API-02 ({@link RelationPort}).
 */
public interface CorrespondentPort {

    /**
     * ADR 0046 (point 5) : {@code owner} est ou a été membre d'une conversation où {@code caller} est membre actif,
     * conversation directe comprise.
     */
    boolean correspondents(UserId caller, UserId owner);

    /**
     * ADR 0052 (décision 1), ADR 0053 (décision 6) : le certificat {@code serial} de {@code owner} signe une opération du
     * journal d'un groupe que {@code caller} peut lire.
     */
    boolean signsReadableGroupOp(UserId caller, UserId owner, byte[] serial);
}
