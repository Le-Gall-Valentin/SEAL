package fr.vlegall.seal.keys.domain.port.out;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;

/**
 * Qui peut lire un certificat par numéro de série, pour vérifier un historique (contexte {@code conversations}) ; les
 * clés qui servent à chiffrer gardent la règle d'API-02 ({@link RelationPort}).
 */
public interface CorrespondentPort {

    /**
     * ADR 0046 (point 5), ADR 0061 (décisions 2 et 15) : {@code owner} est ou a été membre d'une conversation où
     * {@code caller} est ou a été membre, directe comprise, pendant ce que {@code caller} voit ; un ancien membre ne lit
     * qu'un certificat émis ({@code issuedAt}) avant son départ.
     */
    boolean correspondents(UserId caller, UserId owner, Instant issuedAt);

    /**
     * ADR 0052 (décision 1), ADR 0053 (décision 6) : le certificat {@code serial} de {@code owner} signe une opération du
     * journal d'un groupe que {@code caller} peut lire.
     */
    boolean signsReadableGroupOp(UserId caller, UserId owner, byte[] serial);
}
