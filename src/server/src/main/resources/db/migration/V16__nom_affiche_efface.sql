-- SEC-24, ADR 0057 (décision 14) : la suppression du compte efface aussi le nom affiché (ACC-07 garde l'identifiant,
-- réservé à vie). La colonne n'est nulle que pour un compte supprimé ; les comptes déjà supprimés perdent le leur.
ALTER TABLE users ALTER COLUMN display_name DROP NOT NULL;
UPDATE users SET display_name = NULL WHERE status = 'DELETED';
ALTER TABLE users ADD CONSTRAINT users_display_name_until_deleted CHECK (display_name IS NOT NULL OR status = 'DELETED');
