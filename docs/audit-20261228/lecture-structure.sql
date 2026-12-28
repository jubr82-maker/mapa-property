-- =====================================================================
-- MAPA Property : lecture de la structure de la base (audit du 28/12/2026)
--
-- CE QUE CETTE REQUETE LIT
--   La structure seulement : noms des tables et des colonnes, types, regles
--   d'acces, droits du role public (anon) et du role connecte
--   (authenticated), vues, fonctions, contraintes, liens entre tables, index,
--   declencheurs, tables diffusees en direct, droits par defaut, et reglages
--   des espaces de stockage. Pour chaque table, le nombre de lignes ESTIME par
--   Postgres (une statistique interne : la table elle-meme n'est pas ouverte).
--
-- CE QU'ELLE NE LIT PAS
--   Aucune ligne d'aucune table du site : pas un nom, pas un e-mail, pas un
--   telephone, pas un document. Les seules lignes lues sont celles du
--   catalogue interne de Postgres et la liste des espaces de stockage (leur
--   nom et leurs reglages, jamais les fichiers).
--   Le texte d'une seule fonction est lu : is_mapa_admin, celle qui decide qui
--   est administrateur. Partout, une adresse e-mail est remplacee par [e-mail].
--   Les taches planifiees de la base ne sont pas lues, car leur texte pourrait
--   contenir une cle : le sujet 12 dit seulement si pg_cron est installe.
--
-- CE QU'ELLE CHANGE
--   Rien. C'est un seul SELECT.
--
-- MODE D'EMPLOI (Julien)
--   1. Supabase, menu SQL Editor, nouvelle requete.
--   2. Coller tout ce fichier, puis Run.
--   3. Le resultat a 18 lignes (une par sujet). Bouton Export, puis
--      « Copy as JSON », et coller le resultat dans la prochaine session.
-- =====================================================================
with
rel as (
  select c.oid, n.nspname as schema, c.relname as nom, c.relkind, c.relrowsecurity, c.relforcerowsecurity, c.reloptions,
         pg_get_userbyid(c.relowner) as proprietaire
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
),
droits as (
  select r.*,
         concat_ws(',',
           case when has_table_privilege('anon', r.oid, 'SELECT') then 'lire' end,
           case when has_table_privilege('anon', r.oid, 'INSERT') then 'ajouter' end,
           case when has_table_privilege('anon', r.oid, 'UPDATE') then 'modifier' end,
           case when has_table_privilege('anon', r.oid, 'DELETE') then 'supprimer' end) as anon,
         concat_ws(',',
           case when has_table_privilege('authenticated', r.oid, 'SELECT') then 'lire' end,
           case when has_table_privilege('authenticated', r.oid, 'INSERT') then 'ajouter' end,
           case when has_table_privilege('authenticated', r.oid, 'UPDATE') then 'modifier' end,
           case when has_table_privilege('authenticated', r.oid, 'DELETE') then 'supprimer' end) as connecte
  from rel r
)
select 1 as ordre, 'tables : regles actives et droits' as sujet, count(*) as nombre,
       string_agg(nom || ' | regles actives : ' || case when relrowsecurity then 'oui' else 'NON' end
         || case when relforcerowsecurity then ' (forcees)' else '' end
         || ' | anon : ' || coalesce(nullif(anon, ''), 'rien')
         || ' | authenticated : ' || coalesce(nullif(connecte, ''), 'rien'), E'\n' order by nom) as detail
from droits where relkind in ('r', 'p', 'f')

union all
select 2, 'vues : droits et mode', count(*),
       string_agg(nom || ' | proprietaire : ' || proprietaire || ' | options : ' || coalesce(array_to_string(reloptions, ','), 'aucune')
         || ' | anon : ' || coalesce(nullif(anon, ''), 'rien')
         || ' | authenticated : ' || coalesce(nullif(connecte, ''), 'rien'), E'\n' order by nom)
from droits where relkind in ('v', 'm')

union all
select 3, 'colonnes et types', count(*),
       string_agg(ligne, E'\n' order by nom)
from (
  select r.nom, r.nom || ' : ' || string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || case when a.attnotnull then ' obligatoire' else '' end, ', ' order by a.attnum) as ligne
  from rel r join pg_catalog.pg_attribute a on a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
  group by r.nom
) colonnes

union all
select 4, 'droits donnes colonne par colonne', count(*),
       string_agg(r.nom || '.' || a.attname || ' : ' || array_to_string(a.attacl, ' ; '), E'\n' order by r.nom, a.attnum)
from rel r join pg_catalog.pg_attribute a on a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped and a.attacl is not null

union all
select 5, 'regles d''acces (public et stockage)', count(*),
       string_agg(schemaname || '.' || tablename || ' | ' || policyname || ' | ' || permissive || ' | ' || cmd || ' | roles : ' || array_to_string(roles, ',')
         || ' | lecture : ' || regexp_replace(coalesce(qual, 'aucune condition'), '[[:alnum:]._+-]+@[[:alnum:].-]+', '[e-mail]', 'g')
         || ' | ecriture : ' || regexp_replace(coalesce(with_check, 'aucune condition'), '[[:alnum:]._+-]+@[[:alnum:].-]+', '[e-mail]', 'g'),
         E'\n' order by schemaname, tablename, policyname)
from pg_catalog.pg_policies where schemaname in ('public', 'storage')

union all
select 6, 'espaces de stockage', count(*),
       string_agg(id || ' | public : ' || case when public then 'OUI' else 'non' end
         || ' | taille maximale : ' || coalesce(file_size_limit::text, 'aucune limite')
         || ' | types : ' || coalesce(array_to_string(allowed_mime_types, ','), 'tous'), E'\n' order by id)
from storage.buckets

union all
select 7, 'stockage : regles actives sur objects et buckets', count(*),
       string_agg(c.relname || ' | regles actives : ' || case when c.relrowsecurity then 'oui' else 'NON' end, E'\n' order by c.relname)
from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'storage' and c.relname in ('objects', 'buckets')

union all
select 8, 'fonctions : droits et mode', count(*),
       string_agg(p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')'
         || ' | security definer : ' || case when p.prosecdef then 'OUI' else 'non' end
         || ' | search_path : ' || coalesce((select string_agg(x, ',') from unnest(p.proconfig) x where x like 'search_path=%'), 'non fixe')
         || ' | anon : ' || case when has_function_privilege('anon', p.oid, 'EXECUTE') then 'OUI' else 'non' end
         || ' | authenticated : ' || case when has_function_privilege('authenticated', p.oid, 'EXECUTE') then 'oui' else 'non' end, E'\n' order by p.proname)
from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and not exists (select 1 from pg_catalog.pg_depend d where d.objid = p.oid and d.classid = 'pg_catalog.pg_proc'::regclass and d.deptype = 'e')

union all
select 9, 'contraintes de verification (dont le chiffrement)', count(*),
       string_agg(r.nom || ' | ' || k.conname || ' | verifiee sur les anciennes lignes : ' || case when k.convalidated then 'oui' else 'NON' end
         || ' | ' || pg_get_constraintdef(k.oid), E'\n' order by r.nom, k.conname)
from pg_catalog.pg_constraint k join rel r on r.oid = k.conrelid where k.contype = 'c'

union all
select 10, 'declencheurs', count(*),
       string_agg(r.nom || ' | ' || t.tgname || ' | actif : ' || case when t.tgenabled = 'D' then 'NON' else 'oui' end, E'\n' order by r.nom, t.tgname)
from pg_catalog.pg_trigger t join rel r on r.oid = t.tgrelid where not t.tgisinternal

union all
select 11, 'tables diffusees en direct', count(*),
       string_agg(pubname || ' : ' || schemaname || '.' || tablename, E'\n' order by pubname, schemaname, tablename)
from pg_catalog.pg_publication_tables where schemaname not in ('pg_catalog', 'information_schema')

union all
select 12, 'extensions', count(*),
       string_agg(e.extname || ' ' || e.extversion || ' (schema ' || n.nspname || ')', E'\n' order by e.extname)
from pg_catalog.pg_extension e join pg_catalog.pg_namespace n on n.oid = e.extnamespace

union all
select 13, 'regle qui decide qui est administrateur', count(*),
       string_agg(p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') : '
         || regexp_replace(p.prosrc, '[[:alnum:]._+-]+@[[:alnum:].-]+', '[e-mail]', 'g'), E'\n' order by p.proname)
from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'is_mapa_admin'

union all
select 14, 'texte des vues', count(*),
       string_agg(r.nom || ' : ' || regexp_replace(pg_get_viewdef(r.oid), '[[:alnum:]._+-]+@[[:alnum:].-]+', '[e-mail]', 'g'), E'\n' order by r.nom)
from rel r where r.relkind in ('v', 'm')

union all
select 15, 'liens entre tables et effet d''une suppression', count(*),
       string_agg(r.nom || ' | ' || k.conname || ' | ' || pg_get_constraintdef(k.oid), E'\n' order by r.nom, k.conname)
from pg_catalog.pg_constraint k join rel r on r.oid = k.conrelid where k.contype = 'f'

union all
select 16, 'index', count(*),
       string_agg(tablename || ' | ' || indexdef, E'\n' order by tablename, indexname)
from pg_catalog.pg_indexes where schemaname = 'public'

union all
select 17, 'nombre de lignes estime (-1 : jamais mesure)', count(*),
       string_agg(r.nom || ' : ' || c.reltuples::bigint, E'\n' order by r.nom)
from rel r join pg_catalog.pg_class c on c.oid = r.oid where r.relkind in ('r', 'p')

union all
select 18, 'droits par defaut des futures tables et fonctions', count(*),
       string_agg(pg_get_userbyid(d.defaclrole) || ' | schema : ' || coalesce(n.nspname, 'tous') || ' | objet : ' || d.defaclobjtype::text
         || ' | ' || array_to_string(d.defaclacl, ' ; '), E'\n' order by n.nspname, d.defaclobjtype)
from pg_catalog.pg_default_acl d left join pg_catalog.pg_namespace n on n.oid = d.defaclnamespace

order by 1;
