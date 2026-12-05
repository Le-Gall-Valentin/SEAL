-- GRP-10, ADR 0051 (décision 7) : un groupe créé avant le journal signé n'a pas de CREATE ; aucun client ne peut le
-- vérifier ni le quitter. Ce ne sont que des données de développement : ces groupes et, en cascade, leurs membres,
-- périodes, messages et accusés sont supprimés. Les conversations directes ne changent pas.
DELETE FROM conversations c
WHERE c.type = 'GROUP'
  AND NOT EXISTS (SELECT 1 FROM group_ops o WHERE o.conversation_id = c.id AND o.seq = 1);
