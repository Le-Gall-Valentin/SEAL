package fr.vlegall.seal.messaging.domain.model;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;

/**
 * Refus métier du contexte {@code messaging} (MSG-21 à MSG-25, ADR 0046). Le message ne porte que le code : aucun champ
 * de l'enveloppe n'y est recopié.
 */
public abstract sealed class MessageException extends SealException
        permits MessageException.Invalid,
                MessageException.Duplicate,
                MessageException.KeyNotFound,
                MessageException.CertificateRevoked,
                MessageException.NotFound,
                MessageException.Forbidden,
                MessageException.InvalidSignature {

    private static final long serialVersionUID = 1L;

    private MessageException(ErrorCode code) {
        super(code);
    }

    /** MSG-21, MSG-25 : enveloppe hors du format visible. */
    public static final class Invalid extends MessageException {
        private static final long serialVersionUID = 1L;

        public Invalid() {
            super(ErrorCode.VALIDATION_FAILED);
        }
    }

    /** MSG-25, ADR 0046 (point 3) : messageId déjà reçu, ou senderSeq qui ne dépasse pas le dernier de l'émetteur. */
    public static final class Duplicate extends MessageException {
        private static final long serialVersionUID = 1L;

        public Duplicate() {
            super(ErrorCode.DUPLICATE_MESSAGE);
        }
    }

    /** MSG-24 : certificat inconnu ou d'un autre compte ; ekId absent, expiré ou d'un autre compte. */
    public static final class KeyNotFound extends MessageException {
        private static final long serialVersionUID = 1L;

        public KeyNotFound() {
            super(ErrorCode.KEY_NOT_FOUND);
        }
    }

    /** MSG-24 : le certificat de l'émetteur est révoqué (KEY-34). */
    public static final class CertificateRevoked extends MessageException {
        private static final long serialVersionUID = 1L;

        public CertificateRevoked() {
            super(ErrorCode.CERTIFICATE_REVOKED);
        }
    }

    /** NR-05 : message inconnu, d'une autre conversation, ou dont le compte n'est pas destinataire (ADR 0049). */
    public static final class NotFound extends MessageException {
        private static final long serialVersionUID = 1L;

        public NotFound() {
            super(ErrorCode.NOT_FOUND);
        }
    }

    /** NR-04, ACC-06 : READ d'un compte qui a désactivé les accusés de lecture (ADR 0049, décision 12). */
    public static final class Forbidden extends MessageException {
        private static final long serialVersionUID = 1L;

        public Forbidden() {
            super(ErrorCode.FORBIDDEN);
        }
    }

    /** NR-05 : accusé dont la signature ne vérifie pas avec le certificat du destinataire. */
    public static final class InvalidSignature extends MessageException {
        private static final long serialVersionUID = 1L;

        public InvalidSignature() {
            super(ErrorCode.INVALID_SIGNATURE);
        }
    }
}
