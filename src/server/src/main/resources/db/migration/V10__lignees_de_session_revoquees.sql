-- AUTH-54, ADR 0055 (décision 8) : lignées de session révoquées ou déconnectées. Une lignée est un UUID gravé dans la
-- session à son ouverture et reporté par chaque migration (ADR 0045). Un filtre refuse toute session d'une lignée
-- inscrite ici, même écrite après la révocation par une requête en cours de migration. Purgée au-delà de 12 heures
-- (AUTH-52) : aucune session ne vit plus longtemps.
CREATE TABLE revoked_session_lineages (
  lineage_id uuid PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  revoked_at timestamptz NOT NULL
);
CREATE INDEX revoked_session_lineages_user_id ON revoked_session_lineages (user_id);
