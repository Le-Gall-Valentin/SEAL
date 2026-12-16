-- DATA-05, ADR 0057 (décision 4) : l'application se connecte sous seal_app, qui lit et écrit les données sans jamais
-- toucher au schéma ; Flyway, sous le rôle propriétaire, reste seul à le faire évoluer. Le mot de passe de seal_app
-- est posé à chaque démarrage par ApplicationRoleCallback, depuis SEAL_DB_APP_PASSWORD, jamais écrit ici.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'seal_app') THEN
    CREATE ROLE seal_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  END IF;
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO seal_app', current_database());
END
$$;

GRANT USAGE ON SCHEMA public TO seal_app;
REVOKE CREATE ON SCHEMA public FROM seal_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO seal_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO seal_app;
-- L'historique des migrations n'appartient qu'à Flyway.
REVOKE ALL ON flyway_schema_history FROM seal_app;

-- Les tables et séquences des migrations à venir, créées par le propriétaire, reçoivent les mêmes droits.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO seal_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO seal_app;
