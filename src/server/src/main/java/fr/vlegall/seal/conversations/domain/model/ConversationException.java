package fr.vlegall.seal.conversations.domain.model;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;

/**
 * Refus métier du contexte {@code conversations} (ADR 0039, points 2 et 3), convertis en Problem Details par le
 * gestionnaire commun (ADR 0010). Le message ne porte que le code : aucune saisie n'y est recopiée.
 */
public abstract sealed class ConversationException extends SealException
        permits ConversationException.NotFound,
                ConversationException.Forbidden,
                ConversationException.NotFriends,
                ConversationException.NotAMember,
                ConversationException.GroupFull,
                ConversationException.InvalidName,
                ConversationException.RecipientsMismatch,
                ConversationException.StaleGroupState,
                ConversationException.InvalidOp,
                ConversationException.KeyNotFound,
                ConversationException.CertificateRevoked,
                ConversationException.InvalidSignature {

    private static final long serialVersionUID = 1L;

    private ConversationException(ErrorCode code, String... fields) {
        super(code, fields);
    }

    /** CNV-06 : conversation inconnue, ou appelant qui n'en est pas membre actif ; 404 plutôt que 403. */
    public static final class NotFound extends ConversationException {
        private static final long serialVersionUID = 1L;

        public NotFound() {
            super(ErrorCode.NOT_FOUND);
        }
    }

    /** GRP-03 : action réservée à l'administrateur, ou action de groupe sur une directe. */
    public static final class Forbidden extends ConversationException {
        private static final long serialVersionUID = 1L;

        public Forbidden() {
            super(ErrorCode.FORBIDDEN);
        }
    }

    /** CNV-01, GRP-02, GRP-03, FRD-21 : un identifiant n'est pas un ami actif, sans dire pourquoi. */
    public static final class NotFriends extends ConversationException {
        private static final long serialVersionUID = 1L;

        public NotFriends() {
            super(ErrorCode.NOT_FRIENDS);
        }
    }

    /** ADR 0039 (point 3) : le compte visé n'est pas membre actif. */
    public static final class NotAMember extends ConversationException {
        private static final long serialVersionUID = 1L;

        public NotAMember() {
            super(ErrorCode.NOT_A_MEMBER);
        }
    }

    /** GRP-01 : plus de 50 membres actifs. */
    public static final class GroupFull extends ConversationException {
        private static final long serialVersionUID = 1L;

        public GroupFull() {
            super(ErrorCode.GROUP_FULL);
        }
    }

    /** GRP-01, SEC-01 : nom de groupe hors de la règle. */
    public static final class InvalidName extends ConversationException {
        private static final long serialVersionUID = 1L;

        public InvalidName() {
            super(ErrorCode.VALIDATION_FAILED, "name");
        }
    }

    /** MSG-23 : les destinataires de l'enveloppe ne sont pas exactement les membres actifs. */
    public static final class RecipientsMismatch extends ConversationException {
        private static final long serialVersionUID = 1L;

        public RecipientsMismatch() {
            super(ErrorCode.RECIPIENTS_MISMATCH);
        }
    }

    /** GRP-11, ADR 0051 : l'opération ne suit pas la dernière du journal ; le client relit, recalcule et renvoie. */
    public static final class StaleGroupState extends ConversationException {
        private static final long serialVersionUID = 1L;

        public StaleGroupState() {
            super(ErrorCode.STALE_GROUP_STATE);
        }
    }

    /** ADR 0051 (décisions 2 et 3) : opération de groupe hors de sa forme, ou qui ne correspond pas à sa route. */
    public static final class InvalidOp extends ConversationException {
        private static final long serialVersionUID = 1L;

        public InvalidOp() {
            super(ErrorCode.VALIDATION_FAILED, "op");
        }
    }

    /** GRP-10, ADR 0051 : {@code actorCertSerial} n'est pas un certificat courant de l'acteur. */
    public static final class KeyNotFound extends ConversationException {
        private static final long serialVersionUID = 1L;

        public KeyNotFound() {
            super(ErrorCode.KEY_NOT_FOUND);
        }
    }

    /** GRP-10, ADR 0051 : le certificat de l'acteur est révoqué (KEY-34). */
    public static final class CertificateRevoked extends ConversationException {
        private static final long serialVersionUID = 1L;

        public CertificateRevoked() {
            super(ErrorCode.CERTIFICATE_REVOKED);
        }
    }

    /** GRP-10 : la signature de l'opération ne se vérifie pas avec l'IK de l'acteur. */
    public static final class InvalidSignature extends ConversationException {
        private static final long serialVersionUID = 1L;

        public InvalidSignature() {
            super(ErrorCode.INVALID_SIGNATURE);
        }
    }
}
