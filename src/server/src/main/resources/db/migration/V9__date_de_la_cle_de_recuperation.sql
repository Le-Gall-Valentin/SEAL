-- KEY-35, ADR 0054 (décision 3) : date de la clé de récupération, posée à la création du coffre, par la
-- réinitialisation de l'identité (KEY-34) et par la régénération ; la rotation du trousseau (KEY-32) ne la change pas.
-- Un coffre existant reprend la date de sa dernière écriture.
ALTER TABLE key_vaults ADD COLUMN recovery_key_at timestamptz;
UPDATE key_vaults SET recovery_key_at = updated_at;
ALTER TABLE key_vaults ALTER COLUMN recovery_key_at SET NOT NULL;
