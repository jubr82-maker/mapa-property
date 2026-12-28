-- =====================================================================
-- 80b : SAUVEGARDE DE LA STRUCTURE COMPLETE DE LA BASE
-- MAPA Property, audit du 28 decembre 2026 (defaut E3). A lancer par Julien.
--
-- A QUOI IL SERT
--   La sauvegarde de la nuit prenait les tables et leurs lignes, mais pas les
--   fonctions, les vues, les declencheurs, les types ni les droits. Une
--   restauration dans une base vide echouait donc, ou rouvrait des acces.
--   Ce fichier remplace la fonction qui decrit la base (SQL 22) par une
--   version qui decrit tout. La sauvegarde de la nuit l'utilise d'elle-meme.
--
-- CE QU'IL CHANGE
--   Une seule fonction, en lecture seule : public.mapa_backup_catalog().
--   Appel reserve au serveur (service_role), comme avant.
--
-- CE QU'IL NE CHANGE PAS
--   Aucune table, aucune ligne, aucune regle, aucun droit d'un compte.
--   La sauvegarde contient en plus l'identifiant et l'adresse e-mail des
--   comptes de connexion a l'admin (chiffres avec le reste) : ils servent a
--   relier ces comptes apres une restauration. Jamais de mot de passe.
--
-- QUAND LE LANCER
--   Des que possible, avant ou apres la mise en ligne, apres le SQL 80.
--   Sans lui, le site et la sauvegarde continuent comme avant, avec
--   « structure=partielle » dans le journal des taches. Relancable.
--
-- COMMENT VERIFIER
--   1. Coller le fichier entier dans l'editeur SQL, Run. Le tableau de fin doit
--      afficher « OK » partout. La fonction est essayee avant d'etre validee :
--      en cas d'erreur, rien n'est change.
--   2. Admin, Sante du site, « Lancer une sauvegarde maintenant » : le resultat
--      doit finir par « structure=complete ». S'il finit par
--      « structure=partielle », la ligne 5 du tableau dit ce qui manque.
--
-- RETOUR EN ARRIERE
--   Relancer supabase/manual/execution/22_sauvegarde_catalogue.sql en entier.
-- =====================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.mapa_backup_catalog()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $catalogue$
  WITH espace AS (SELECT 'public'::regnamespace::oid AS id),
  roles(nom) AS (VALUES ('anon'), ('authenticated'), ('service_role')),
  -- Tout ce qu'une extension apporte revient avec elle : jamais copie.
  apportes AS (SELECT d.classid, d.objid FROM pg_depend d WHERE d.deptype = 'e'),
  relations AS (
    SELECT c.* FROM pg_class c, espace e
    WHERE c.relnamespace = e.id AND NOT EXISTS (SELECT 1 FROM apportes a WHERE a.classid = 'pg_class'::regclass AND a.objid = c.oid)
  ),
  fonctions AS (
    SELECT p.* FROM pg_proc p, espace e
    WHERE p.pronamespace = e.id AND NOT EXISTS (SELECT 1 FROM apportes a WHERE a.classid = 'pg_proc'::regclass AND a.objid = p.oid)
  ),
  types AS (
    SELECT t.* FROM pg_type t, espace e
    WHERE t.typnamespace = e.id AND NOT EXISTS (SELECT 1 FROM apportes a WHERE a.classid = 'pg_type'::regclass AND a.objid = t.oid)
  ),
  -- Droits du public et des trois roles du site, sur chaque objet.
  droits AS (
    SELECT 'TABLE' AS kind, 'public.' || quote_ident(c.relname) AS name, NULL::text AS col, x.grantee, x.privilege_type
    FROM relations c, LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) x WHERE c.relkind IN ('r', 'p', 'v')
    UNION ALL
    SELECT 'TABLE', 'public.' || quote_ident(c.relname), a.attname::text, x.grantee, x.privilege_type
    FROM relations c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attacl IS NOT NULL, LATERAL aclexplode(a.attacl) x
    WHERE c.relkind IN ('r', 'p', 'v')
    UNION ALL
    SELECT 'SEQUENCE', 'public.' || quote_ident(c.relname), NULL, x.grantee, x.privilege_type
    FROM relations c, LATERAL aclexplode(coalesce(c.relacl, acldefault('s', c.relowner))) x
    WHERE c.relkind = 'S' AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'i')
    UNION ALL
    SELECT 'ROUTINE', 'public.' || quote_ident(p.proname) || '(' || pg_get_function_identity_arguments(p.oid) || ')', NULL, x.grantee, x.privilege_type
    FROM fonctions p, LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x WHERE p.prokind IN ('f', 'p')
  )
  SELECT jsonb_build_object(
    'version', 2,
    'generated_at', now(),
    'extensions', coalesce((
      SELECT jsonb_agg(jsonb_build_object('name', x.extname, 'schema', n.nspname) ORDER BY x.oid)
      FROM pg_extension x JOIN pg_namespace n ON n.oid = x.extnamespace
    ), '[]'::jsonb),
    'types', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', t.typname, 'kind', t.typtype,
        'labels', coalesce((SELECT jsonb_agg(l.enumlabel ORDER BY l.enumsortorder) FROM pg_enum l WHERE l.enumtypid = t.oid), '[]'::jsonb),
        'base', CASE WHEN t.typtype = 'd' THEN format_type(t.typbasetype, t.typtypmod) END,
        'not_null', t.typnotnull, 'default', t.typdefault,
        'checks', coalesce((SELECT jsonb_agg(pg_get_constraintdef(k.oid) ORDER BY k.conname) FROM pg_constraint k WHERE k.contypid = t.oid AND k.contype = 'c'), '[]'::jsonb)
      ) ORDER BY t.oid)
      FROM types t WHERE t.typtype IN ('e', 'd')
    ), '[]'::jsonb),
    'functions', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', p.proname,
        'signature', 'public.' || quote_ident(p.proname) || '(' || pg_get_function_identity_arguments(p.oid) || ')',
        'def', pg_get_functiondef(p.oid),
        -- Tables ou vues citees dans les parametres ou le resultat : la
        -- fonction doit alors etre creee apres elles.
        'relations', coalesce((
          SELECT jsonb_agg(DISTINCT c.relname)
          FROM pg_type ty
          LEFT JOIN pg_type el ON el.oid = ty.typelem
          JOIN relations c ON c.reltype IN (ty.oid, el.oid)
          WHERE ty.oid = p.prorettype OR ty.oid = ANY (p.proargtypes::oid[]) OR ty.oid = ANY (p.proallargtypes)
        ), '[]'::jsonb)
      ) ORDER BY p.oid)
      FROM fonctions p WHERE p.prokind IN ('f', 'p')
    ), '[]'::jsonb),
    'views', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', c.relname, 'def', pg_get_viewdef(c.oid), 'options', coalesce(to_jsonb(c.reloptions), '[]'::jsonb),
        'relations', coalesce((
          SELECT jsonb_agg(DISTINCT v.relname)
          FROM pg_rewrite r
          JOIN pg_depend d ON d.classid = 'pg_rewrite'::regclass AND d.objid = r.oid AND d.refclassid = 'pg_class'::regclass
          JOIN pg_class v ON v.oid = d.refobjid AND v.relkind = 'v' AND v.oid <> c.oid
          WHERE r.ev_class = c.oid
        ), '[]'::jsonb)
      ) ORDER BY c.oid)
      FROM relations c WHERE c.relkind = 'v'
    ), '[]'::jsonb),
    'triggers', coalesce((
      SELECT jsonb_agg(jsonb_build_object('table', c.relname, 'name', g.tgname, 'def', pg_get_triggerdef(g.oid), 'enabled', g.tgenabled) ORDER BY c.relname, g.tgname)
      FROM pg_trigger g JOIN relations c ON c.oid = g.tgrelid AND c.relkind IN ('r', 'p')
      WHERE NOT g.tgisinternal
    ), '[]'::jsonb),
    'grants', coalesce((
      SELECT jsonb_agg(jsonb_build_object('kind', g.kind, 'name', g.name, 'column', g.col, 'role', g.role, 'privileges', g.privileges) ORDER BY g.kind, g.name, g.role)
      FROM (
        SELECT d.kind, d.name, d.col, CASE WHEN d.grantee = 0 THEN 'PUBLIC' ELSE a.rolname::text END AS role,
               jsonb_agg(DISTINCT d.privilege_type) AS privileges
        FROM droits d LEFT JOIN pg_roles a ON a.oid = d.grantee
        WHERE d.grantee = 0 OR a.rolname::text IN (SELECT nom FROM roles)
        GROUP BY 1, 2, 3, 4
      ) g
    ), '[]'::jsonb),
    'storage_buckets', coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id) FROM storage.buckets b), '[]'::jsonb),
    'storage_policies', coalesce((
      SELECT jsonb_agg(jsonb_build_object('name', p.policyname, 'permissive', p.permissive, 'cmd', p.cmd, 'roles', p.roles, 'using', p.qual, 'check', p.with_check) ORDER BY p.policyname)
      FROM pg_policies p WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
    ), '[]'::jsonb),
    'auth_users', coalesce((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email) ORDER BY u.id) FROM auth.users u), '[]'::jsonb),
    -- Ce que la restauration ne sait pas recreer : dit dans le journal.
    'not_covered', coalesce((
      SELECT jsonb_agg(x.texte ORDER BY x.texte)
      FROM (
        SELECT 'vue materialisee ' || c.relname AS texte FROM relations c WHERE c.relkind = 'm'
        UNION ALL SELECT 'table partitionnee ou heritee ' || c.relname FROM relations c WHERE c.relkind IN ('p', 'f') OR (c.relkind = 'r' AND (c.relispartition OR EXISTS (SELECT 1 FROM pg_inherits i WHERE i.inhrelid = c.oid)))
        UNION ALL SELECT 'type ' || t.typname FROM types t LEFT JOIN pg_class c ON c.oid = t.typrelid WHERE t.typtype = 'r' OR (t.typtype = 'c' AND c.relkind = 'c')
        UNION ALL SELECT 'declencheur d''evenement ' || v.evtname FROM pg_event_trigger v JOIN fonctions p ON p.oid = v.evtfoid
        UNION ALL SELECT 'fonction d''agregat ' || p.proname FROM fonctions p WHERE p.prokind IN ('a', 'w')
        UNION ALL SELECT 'regle de reecriture sur ' || c.relname FROM pg_rewrite r JOIN relations c ON c.oid = r.ev_class WHERE r.rulename <> '_RETURN'
        UNION ALL SELECT 'declencheur ' || g.tgname || ' hors du schema public' FROM pg_trigger g JOIN fonctions p ON p.oid = g.tgfoid JOIN pg_class c ON c.oid = g.tgrelid, espace e WHERE NOT g.tgisinternal AND c.relnamespace <> e.id
      ) x
    ), '[]'::jsonb),
    'tables', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', c.relname,
        'rls', c.relrowsecurity,
        'force_rls', c.relforcerowsecurity,
        'columns', (
          SELECT jsonb_agg(jsonb_build_object(
            'name', a.attname,
            'type', format_type(a.atttypid, a.atttypmod),
            'not_null', a.attnotnull,
            'default', pg_get_expr(d.adbin, d.adrelid),
            'identity', nullif(a.attidentity::text, ''),
            'generated', a.attgenerated <> ''
          ) ORDER BY a.attnum)
          FROM pg_attribute a
          LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
          WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
        ),
        'primary_key', (
          SELECT jsonb_agg(a.attname ORDER BY array_position(i.indkey::int[], a.attnum::int))
          FROM pg_index i
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
          WHERE i.indrelid = c.oid AND i.indisprimary
        ),
        'constraints', coalesce((
          SELECT jsonb_agg(jsonb_build_object('name', co.conname, 'type', co.contype, 'def', pg_get_constraintdef(co.oid)) ORDER BY co.contype, co.conname)
          FROM pg_constraint co WHERE co.conrelid = c.oid
        ), '[]'::jsonb),
        'indexes', coalesce((
          SELECT jsonb_agg(pg_get_indexdef(i.indexrelid))
          FROM pg_index i
          WHERE i.indrelid = c.oid AND NOT i.indisprimary
            -- Index deja recree par sa contrainte. Un lien venu d'une autre table
            -- cite aussi l'index : il ne doit pas le faire oublier.
            AND NOT EXISTS (SELECT 1 FROM pg_constraint co WHERE co.conindid = i.indexrelid AND co.contype IN ('p', 'u', 'x'))
        ), '[]'::jsonb),
        'policies', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'name', p.policyname, 'permissive', p.permissive, 'cmd', p.cmd,
            'roles', p.roles, 'using', p.qual, 'check', p.with_check
          ))
          FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname
        ), '[]'::jsonb)
      ) ORDER BY c.relname)
      FROM relations c WHERE c.relkind IN ('r', 'p')
    ), '[]'::jsonb),
    'sequences', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', c.relname, 'last_value', s.last_value,
        'identity', coalesce(d.deptype = 'i', false), 'owner_table', t.relname, 'owner_column', a.attname
      ) ORDER BY c.relname)
      FROM relations c
      JOIN pg_sequences s ON s.schemaname = 'public' AND s.sequencename = c.relname
      LEFT JOIN pg_depend d ON d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.refclassid = 'pg_class'::regclass AND d.refobjsubid > 0 AND d.deptype IN ('a', 'i')
      LEFT JOIN pg_class t ON t.oid = d.refobjid
      LEFT JOIN pg_attribute a ON a.attrelid = d.refobjid AND a.attnum = d.refobjsubid
      WHERE c.relkind = 'S'
    ), '[]'::jsonb)
  );
$catalogue$;

REVOKE ALL ON FUNCTION public.mapa_backup_catalog() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mapa_backup_catalog() TO service_role;

-- Essai avant de valider : la moindre erreur annule tout, et la sauvegarde de
-- la nuit garde l'ancienne fonction.
DO $essai$
BEGIN
  PERFORM public.mapa_backup_catalog();
END $essai$;

COMMIT;

-- ---------------------------------------------------------------------
-- VERIFICATION (seul tableau affiche)
-- ---------------------------------------------------------------------
WITH c AS (SELECT public.mapa_backup_catalog() AS j)
SELECT 1 AS ordre, 'version de la description'::text AS controle, CASE WHEN j->>'version' = '2' THEN 'OK' ELSE 'ERREUR' END::text AS resultat FROM c
UNION ALL
SELECT 2, 'tables decrites', CASE WHEN jsonb_array_length(j->'tables') = (SELECT count(*) FROM pg_tables WHERE schemaname = 'public') THEN 'OK, ' ELSE 'ERREUR, ' END || jsonb_array_length(j->'tables') FROM c
UNION ALL
SELECT 3, 'fonction des acces admin decrite', CASE WHEN jsonb_path_exists(j, '$.functions[*] ? (@.name == "is_mapa_admin")') THEN 'OK' ELSE 'ERREUR' END FROM c
UNION ALL
SELECT 4, 'fonctions, vues, declencheurs, droits', 'OK, ' || jsonb_array_length(j->'functions') || ', ' || jsonb_array_length(j->'views') || ', ' || jsonb_array_length(j->'triggers') || ', ' || jsonb_array_length(j->'grants') FROM c
UNION ALL
SELECT 5, 'elements non sauvegardes', CASE WHEN jsonb_array_length(j->'not_covered') = 0 THEN 'OK, aucun' ELSE 'A NOTER : ' || (j->>'not_covered') END FROM c
UNION ALL
SELECT 6, 'appel ferme au public et aux comptes connectes', CASE WHEN has_function_privilege('anon', 'public.mapa_backup_catalog()', 'EXECUTE') OR has_function_privilege('authenticated', 'public.mapa_backup_catalog()', 'EXECUTE') THEN 'ERREUR' ELSE 'OK' END
ORDER BY ordre;
