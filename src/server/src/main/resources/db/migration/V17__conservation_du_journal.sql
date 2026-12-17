-- DATA-06, ADR 0058 (décision 4) : le journal de sécurité est conservé 90 jours. seal_app n'y a ni UPDATE ni DELETE
-- (V14) : cette fonction, qui appartient au propriétaire, est sa seule porte de sortie, et la base y borne elle-même la
-- purge. Même par une injection SQL, l'application ne peut effacer que ce qui a plus de 90 jours. search_path est fixé
-- et la table nommée avec son schéma : aucun objet de l'appelant ne peut se substituer à ceux de la fonction.
-- clock_timestamp() plutôt que now() : now() date le début de la transaction de l'appelant, qui peut être ancien.
-- 2160 heures plutôt que 90 jours : un intervalle en jours suit les changements d'heure du fuseau de la session ;
-- 90 × 24 heures exactes, comme Duration.ofDays(90) côté Java.
CREATE FUNCTION purge_security_events(cutoff timestamptz) RETURNS bigint
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  deleted bigint;
BEGIN
  IF cutoff IS NULL OR cutoff > clock_timestamp() - interval '2160 hours' THEN
    RAISE EXCEPTION 'DATA-06 : le journal de sécurité est conservé 90 jours'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  DELETE FROM public.security_events WHERE created_at < cutoff;
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN deleted;
END
$$;

REVOKE ALL ON FUNCTION purge_security_events(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION purge_security_events(timestamptz) TO seal_app;
