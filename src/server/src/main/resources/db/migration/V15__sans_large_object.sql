-- DATA-05, ADR 0057 (décision 13) : créer un large object ne demande aucun droit. seal_app pourrait en créer et en
-- posséder, hors du schéma ; SEAL n'en utilise aucun. PUBLIC perd donc l'exécution des fonctions qui en créent ; le
-- propriétaire garde ce droit.
REVOKE EXECUTE ON FUNCTION lo_creat(integer), lo_create(oid), lo_from_bytea(oid, bytea) FROM PUBLIC;
