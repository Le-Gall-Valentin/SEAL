-- DATA-05, ADR 0057 (décision 13, Q3) : PUBLIC perd le droit de créer des objets temporaires dans la base. Sans lui,
-- seal_app ne peut plus masquer une vraie table par une table temporaire du même nom sur une connexion partagée. Le
-- propriétaire garde ce droit.
DO $$
BEGIN
  EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC', current_database());
END
$$;

-- SEC-20, ADR 0057 (décision 13, Q4) : le journal de sécurité n'accepte de l'application que des ajouts. La
-- suppression d'un compte est logique (ACC-07) ; une suppression physique passerait par l'action référentielle
-- SET NULL, exécutée sous le propriétaire.
REVOKE UPDATE, DELETE ON security_events FROM seal_app;
