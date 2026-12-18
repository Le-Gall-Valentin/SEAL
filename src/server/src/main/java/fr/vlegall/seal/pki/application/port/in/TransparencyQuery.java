package fr.vlegall.seal.pki.application.port.in;

import fr.vlegall.seal.pki.domain.model.SignedTreeHead;
import java.util.List;

/**
 * KEY-15, ADR 0059, PROTOCOL.md section 13 : lecture du journal de transparence. Les erreurs de saisie sont des
 * {@code SealException} : 400 {@code VALIDATION_FAILED} pour des tailles incohérentes, 404 {@code NOT_FOUND} pour un
 * certificat absent de l'arbre demandé.
 */
public interface TransparencyQuery {

    /** La tête de l'arbre entier, maintenant, signée par l'Autorité. */
    SignedHead head();

    /** La preuve d'inclusion du certificat {@code serial} dans l'arbre des {@code treeSize} premières feuilles. */
    Inclusion inclusion(byte[] serial, long treeSize);

    /** La preuve de cohérence entre les tailles {@code from} et {@code to}, avec {@code 0 < from < to}. */
    List<byte[]> consistency(long from, long to);

    /** Une tête et la signature de l'Autorité sur ses octets canoniques. */
    interface SignedHead {
        SignedTreeHead head();

        byte[] signature();
    }

    /** L'index de la feuille, la taille de l'arbre et le chemin, de la feuille vers la racine. */
    interface Inclusion {
        long leafIndex();

        long treeSize();

        List<byte[]> path();
    }
}
