package fr.vlegall.seal.keys.domain.port.out;

import fr.vlegall.seal.common.UserId;

/**
 * ADR 0046 (point 5) : {@code owner} est ou a été membre d'une conversation où {@code caller} est membre actif,
 * conversation directe comprise (contexte {@code conversations}). Il ne sert qu'aux certificats par numéro de série, pour
 * vérifier l'historique ; les clés qui servent à chiffrer gardent la règle d'API-02 ({@link RelationPort}).
 */
@FunctionalInterface
public interface CorrespondentPort {

    boolean correspondents(UserId caller, UserId owner);
}
