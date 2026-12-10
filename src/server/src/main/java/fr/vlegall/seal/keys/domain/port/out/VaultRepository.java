package fr.vlegall.seal.keys.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.domain.model.SavedVault;
import fr.vlegall.seal.keys.domain.model.Vault;
import java.util.Optional;

/** Table {@code key_vaults} : un coffre par compte, versionné (KEY-32, ADR 0025 point 6). */
public interface VaultRepository {

    Optional<SavedVault> find(UserId user);

    /**
     * Écrit le coffre s'il suit la version enregistrée : version 1 sans coffre, sinon version enregistrée plus 1 avec
     * la même enveloppe de la clé de récupération (sel, nonceK, VDK enveloppée ; ADR 0054, décision 15). Faux sinon,
     * même sous concurrence. Le premier coffre date sa clé de récupération ; la rotation (KEY-32) garde la date
     * enregistrée (ADR 0054, décision 3).
     */
    boolean save(UserId user, Vault vault);

    /**
     * KEY-34, KEY-35 : remplace un coffre existant par la version suivante, protégée par une nouvelle clé de
     * récupération, datée de l'écriture. Faux sans coffre ou si la version ne suit pas, même sous concurrence.
     */
    boolean saveWithNewRecoveryKey(UserId user, Vault vault);

    /** ACC-07 : efface le coffre du compte. */
    void forget(UserId user);
}
