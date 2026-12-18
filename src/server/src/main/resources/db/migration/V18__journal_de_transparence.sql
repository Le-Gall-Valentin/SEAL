-- KEY-15 (ADR 0059, décision 2 ; PROTOCOL.md, section 13) : journal de transparence des certificats, contigu et en
-- ajout seul. La feuille d'index n est le n-ième certificat émis ; son empreinte est SHA-256(0x00 || cert_bytes).
CREATE TABLE transparency_log (
  leaf_index  bigint PRIMARY KEY CHECK (leaf_index >= 0),
  serial      bytea NOT NULL UNIQUE REFERENCES identity_certificates,
  leaf_hash   bytea NOT NULL CHECK (octet_length(leaf_hash) = 32),
  appended_at timestamptz NOT NULL
);

-- Les certificats déjà émis entrent dans l'ordre de leur émission.
INSERT INTO transparency_log (leaf_index, serial, leaf_hash, appended_at)
SELECT row_number() OVER (ORDER BY not_before, serial) - 1,
       serial,
       sha256('\x00'::bytea || cert_bytes),
       now()
FROM identity_certificates;

-- DATA-05 : seal_app lit et ajoute ; il ne modifie ni ne supprime aucune feuille.
GRANT SELECT, INSERT ON transparency_log TO seal_app;
REVOKE UPDATE, DELETE, TRUNCATE ON transparency_log FROM seal_app;
