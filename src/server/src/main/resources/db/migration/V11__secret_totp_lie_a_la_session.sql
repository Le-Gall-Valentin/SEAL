-- ADR 0055, décision 14 : un secret TOTP en attente n'est activable que par la session de son setup (sa lignée) et
-- dans les 10 minutes qui suivent. NULL pour un secret actif ou écrit avant cette migration, donc inactivable.
ALTER TABLE totp_factors
  ADD COLUMN pending_lineage uuid,
  ADD COLUMN pending_at timestamptz;
