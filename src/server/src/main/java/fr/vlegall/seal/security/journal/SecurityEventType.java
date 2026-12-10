package fr.vlegall.seal.security.journal;

/** Types d'événements de {@code security_events} (SEC-20). Chaque lot ajoute ceux qu'il produit. */
public enum SecurityEventType {
    /** SEC-10 : une limite de débit a été dépassée. */
    RATE_LIMIT_EXCEEDED,
    /** SEC-20 : inscription, classique (AUTH-10) ou OAuth (AUTH-32). */
    ACCOUNT_REGISTERED,
    /** SEC-20 : courriel d'un compte remplacé, en attente (AUTH-17) ou actif (ACC-02). */
    EMAIL_CHANGED,
    /** SEC-20 : connexion réussie (AUTH-20). */
    LOGIN_SUCCEEDED,
    /** SEC-20 : connexion refusée (AUTH-21) ; la saisie est filtrée (SEC-21). */
    LOGIN_FAILED,
    /** SEC-20 : déconnexion (AUTH-53). */
    LOGOUT,
    /** SEC-20 : sessions d'un compte révoquées (AUTH-16, AUTH-70), avec leur nombre. */
    SESSION_REVOKED,
    /** SEC-20 : mot de passe réinitialisé par lien (AUTH-70). */
    PASSWORD_RESET,
    /** SEC-20 : mot de passe changé depuis les paramètres (ACC-01). */
    PASSWORD_CHANGED,
    /** SEC-20 : clé d'identité publiée et certifiée (KEY-04), avec le numéro de série du certificat. */
    IDENTITY_KEY_PUBLISHED,
    /**
     * SEC-20 : identité réinitialisée (KEY-34, rotation de clé), avec les numéros de série du nouveau certificat et
     * de l'ancien, révoqué dans la même transaction.
     */
    IDENTITY_KEY_RESET,
    /** SEC-20 : sous-clé de chiffrement publiée (KEY-05), avec son ekId. */
    SUBKEY_PUBLISHED,
    /** SEC-20 : clé de récupération régénérée (KEY-35, rotation de clé), avec la version du coffre écrit. */
    RECOVERY_KEY_REGENERATED,
    /** SEC-20 : TOTP activé (AUTH-44, ADR 0055). */
    TOTP_ENABLED,
    /** SEC-20 : TOTP désactivé (AUTH-44, ADR 0055). */
    TOTP_DISABLED,
    /** SEC-20 : codes de secours régénérés (AUTH-43, ADR 0055). */
    RECOVERY_CODES_REGENERATED,
    /** SEC-20 : compte lié à un fournisseur OAuth (AUTH-31), avec le fournisseur. */
    OAUTH_LINKED,
    /** SEC-20 : compte supprimé (ACC-07, ADR 0055). */
    ACCOUNT_DELETED,
    /** SEC-20 : compte délié d'un fournisseur OAuth (ACC-04, ADR 0055), avec le fournisseur. */
    OAUTH_UNLINKED,
    /** FRD-02, ADR 0037 (point 5) : invitation créée, avec l'identifiant interne du destinataire et de l'invitation. */
    FRIEND_REQUEST_SENT,
    /** ADR 0037, point 5 : invitation acceptée, avec l'identifiant interne de l'émetteur et de l'invitation. */
    FRIEND_REQUEST_ACCEPTED,
    /** FRD-11, ADR 0037 (point 5) : ami retiré, avec l'identifiant interne de l'ancien ami. */
    FRIEND_REMOVED
}
