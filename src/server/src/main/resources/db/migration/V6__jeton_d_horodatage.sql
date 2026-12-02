-- NR-03, ADR 0049 (décisions 5 et 6) : chaque message porte le jeton d'horodatage signé par l'Autorité, ses octets
-- canoniques (timestamp_token, prévu par la section 13) et sa signature. Aucun message sans jeton : une base qui garde
-- des messages du lot 4 (développement seulement) doit être recréée, aucune migration ne pouvant les signer.
ALTER TABLE messages ADD COLUMN timestamp_signature bytea;
ALTER TABLE messages ALTER COLUMN timestamp_token SET NOT NULL;
ALTER TABLE messages ALTER COLUMN timestamp_signature SET NOT NULL;
