-- =====================================================================
-- SQL 78 : preparer le chiffrement des mandats et des recherches
-- (audit du 28 dec. 2026, defauts A1 et A2)
--
-- A QUOI IL SERT
--   Les tables mandats et property_search_private gardent en clair le nom,
--   l'e-mail, le telephone, l'adresse et les notes du client. Le site va les
--   chiffrer. Ce fichier prepare la base : il ne chiffre rien lui-meme (la
--   cle n'est jamais dans la base).
--
-- CE QU'IL CHANGE
--   1. Copie des deux tables, telles qu'elles sont, dans
--      mandats_sauvegarde_78 et property_search_private_sauvegarde_78.
--      Regles d'acces actives, aucun droit pour un visiteur ni pour un compte
--      connecte. Lecture par la cle serveur seulement : la sauvegarde de la
--      nuit lit chaque table et echouerait sans ce droit.
--   2. Deux colonnes vides par table : empreinte_email et
--      empreinte_telephone (recherche exacte sans rien dechiffrer).
--
-- CE QU'IL NE CHANGE PAS
--   Aucune ligne existante, aucune regle d'acces, aucun type de colonne.
--
-- ORDRE EXACT (ne pas sauter d'etape)
--   1. ce fichier, AVANT la mise en ligne du code ;
--   2. mise en ligne du site ;
--   3. scripts/chiffrer-existant.mts : essai, puis --appliquer, puis un
--      nouvel essai (attendu : 0 a chiffrer pour chaque table). Ne rien
--      modifier dans l'admin pendant ces quelques minutes ;
--   4. SQL 79 (contraintes).
--   Le site marche aussi si la mise en ligne passe avant ce fichier : il
--   chiffre deja, sans les empreintes, que l'etape 3 calculera.
--
-- COMMENT VERIFIER
--   Le tableau final : quatre lignes, toutes OK.
--
-- COMMENT REVENIR EN ARRIERE
--   Voir la fin du fichier (en commentaire).
--
-- ATTENTION : les deux copies sont EN CLAIR. Les supprimer une fois l'etape 4
-- faite et quelques fiches relues dans l'admin (lignes en fin de fichier).
-- Les sauvegardes de la nuit deja faites gardent aussi les anciennes valeurs,
-- jusqu'a leur remplacement.
--
-- Relancable sans risque : une copie deja faite n'est jamais refaite ni
-- ecrasee. Coller le fichier ENTIER dans l'editeur SQL de Supabase, puis Run.
-- =====================================================================
BEGIN;

DO $$
DECLARE
  t TEXT;
  copie TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['mandats', 'property_search_private'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE NOTICE 'table % absente : ignoree', t;
      CONTINUE;
    END IF;

    -- 1. Copie de sauvegarde, une seule fois.
    copie := t || '_sauvegarde_78';
    IF to_regclass('public.' || copie) IS NULL THEN
      EXECUTE format('CREATE TABLE public.%I AS TABLE public.%I', copie, t);
    END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', copie);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role', copie);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO service_role', copie);

    -- 2. Colonnes d'empreinte, avec leur format et leur index.
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS empreinte_email TEXT', t);
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS empreinte_telephone TEXT', t);
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', t, t || '_empreinte_email_h1');
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (empreinte_email IS NULL OR empreinte_email LIKE ''h1:%%'')', t, t || '_empreinte_email_h1');
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', t, t || '_empreinte_telephone_h1');
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (empreinte_telephone IS NULL OR empreinte_telephone LIKE ''h1:%%'')', t, t || '_empreinte_telephone_h1');
    -- Noms d'index differents de ceux du SQL 56 : son tableau final les compte.
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (empreinte_email) WHERE empreinte_email IS NOT NULL', t || '_recherche_email', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (empreinte_telephone) WHERE empreinte_telephone IS NOT NULL', t || '_recherche_telephone', t);
  END LOOP;
END $$;

COMMIT;

-- Le site voit tout de suite les nouvelles colonnes.
NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- Tableau final (des noms et des etats seulement, aucune donnee)
-- ---------------------------------------------------------------------
SELECT t.nom || ' : copie protegee' AS point,
       CASE WHEN c.oid IS NULL THEN 'ERREUR : copie absente'
            WHEN NOT c.relrowsecurity THEN 'ERREUR : regles inactives'
            WHEN has_table_privilege('anon', c.oid, 'SELECT') OR has_table_privilege('authenticated', c.oid, 'SELECT') THEN 'ERREUR : lisible'
            ELSE 'OK' END AS resultat
FROM (VALUES ('mandats'), ('property_search_private')) AS t(nom)
LEFT JOIN pg_class c ON c.oid = to_regclass('public.' || t.nom || '_sauvegarde_78')
UNION ALL
SELECT t.nom || ' : colonnes d''empreinte',
       CASE WHEN (SELECT count(*) FROM information_schema.columns i
                   WHERE i.table_schema = 'public' AND i.table_name = t.nom
                     AND i.column_name IN ('empreinte_email', 'empreinte_telephone')) = 2 THEN 'OK' ELSE 'ERREUR' END
FROM (VALUES ('mandats'), ('property_search_private')) AS t(nom)
ORDER BY 1;

-- ---------------------------------------------------------------------
-- A LA FIN (apres le SQL 79 et une relecture dans l'admin) : supprimer les
-- deux copies en clair. Definitif.
--   DROP TABLE IF EXISTS public.mandats_sauvegarde_78;
--   DROP TABLE IF EXISTS public.property_search_private_sauvegarde_78;
--
-- RETOUR EN ARRIERE (seulement en cas de probleme, tant que les copies
-- existent). A faire AVANT de remettre l'ancien site en ligne, sinon il
-- afficherait du texte chiffre. Ce qui a ete modifie dans ces champs depuis
-- la copie est perdu, et un mandat cree depuis n'est pas dans la copie.
--   a. Si le SQL 79 est lance : executer d'abord son retour en arriere.
--   b. UPDATE public.mandats m SET client_name = s.client_name, client_email = s.client_email,
--        client_phone = s.client_phone, client_city = s.client_city, bien_adresse = s.bien_adresse,
--        notes = s.notes, admin_notes = s.admin_notes, workflow_history = s.workflow_history,
--        empreinte_email = NULL, empreinte_telephone = NULL
--        FROM public.mandats_sauvegarde_78 s WHERE s.id = m.id;
--   c. UPDATE public.property_search_private p SET client_name = s.client_name, client_email = s.client_email,
--        client_phone = s.client_phone, current_address = s.current_address, notes = s.notes,
--        empreinte_email = NULL, empreinte_telephone = NULL
--        FROM public.property_search_private_sauvegarde_78 s WHERE s.search_id = p.search_id;
--   Les colonnes d'empreinte peuvent rester : l'ancien site ne les lit pas.
-- ---------------------------------------------------------------------
