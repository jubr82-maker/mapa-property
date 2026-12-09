-- =====================================================================
-- 48 ETAPE 1D : AVIS RELUS, INSCRIPTIONS VUES (PASTILLES DE L'ADMIN)
-- MAPA Property, prepare le 2026-12-09. NON EXECUTE par Claude.
--
-- Ajoute (si absent) :
--   public.reviews.reviewed_at          date de relecture d'un avis (vide =
--                                       jamais relu). Pastille « Avis ».
--   public.leads.seen_at                date de premiere consultation d'une
--                                       inscription a la liste d'attente
--                                       (lignes type = 'waitlist').
--                                       Pastille « Liste d'attente ».
--   public.arcova_waitlist.seen_at      idem pour ARCOVA. Pastille « ARCOVA ».
-- Colonnes vides par defaut. Aucune colonne existante n'est modifiee.
--
-- Existant : a la creation de chaque colonne (et seulement a ce moment-la),
-- les lignes deja presentes sont marquees relues ou vues (date du jour) :
-- les pastilles partent de zero et ne comptent que les nouveautes. Rejouer
-- ce fichier ne marque plus rien.
--
-- Acces : aucune regle existante n'est modifiee. Seul ajout, strictement
-- necessaire : un garde (declencheur) sur chacune des trois tables, pour que
-- seul un administrateur puisse ecrire ces colonnes. Le public peut deja
-- ajouter une inscription (formulaires du site) : sans ce garde, il pourrait
-- envoyer une inscription deja « vue », invisible dans la pastille.
--   administrateur (public.is_mapa_admin()) et serveur du site (cle de
--   service, apres la garde de l'admin) : ecriture libre de ces colonnes ;
--   tout autre role : colonne forcee a vide a l'ajout, inchangee sinon.
-- Un avis saisi par un administrateur dans l'admin est deja relu (il l'a
-- ecrit lui-meme) : sa date de relecture est posee a l'ajout.
--
-- MODE D'EMPLOI (fichiers 39 a 47 deja executes)
--   Coller ce fichier ENTIER dans l'editeur SQL Supabase, puis Run.
--   Resultat : UN seul tableau ; chaque ligne doit afficher OK. Les lignes
--   A VERIFIER sont en haut.
-- Rejouable sans erreur. Retour arriere : en fin de fichier, en commentaire.
-- Sans ce fichier, le site fonctionne : pas de pastille pour ces trois
-- modules, aucun message d'erreur.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. Colonnes, et marquage de l'existant a leur creation seulement
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.reviews') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'reviews' AND column_name = 'reviewed_at') THEN
    ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
    UPDATE public.reviews SET reviewed_at = now() WHERE reviewed_at IS NULL;
  END IF;

  IF to_regclass('public.leads') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'leads' AND column_name = 'seen_at') THEN
    ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS seen_at TIMESTAMPTZ;
    UPDATE public.leads SET seen_at = now() WHERE seen_at IS NULL AND type = 'waitlist';
  END IF;

  IF to_regclass('public.arcova_waitlist') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'arcova_waitlist' AND column_name = 'seen_at') THEN
    ALTER TABLE public.arcova_waitlist ADD COLUMN IF NOT EXISTS seen_at TIMESTAMPTZ;
    UPDATE public.arcova_waitlist SET seen_at = now() WHERE seen_at IS NULL;
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 2. Garde : seul un administrateur ecrit ces colonnes
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mapa_guard_reviewed_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN
    RETURN NEW;
  END IF;
  IF COALESCE(public.is_mapa_admin(), false) THEN
    -- Avis saisi par un administrateur : deja relu.
    IF TG_OP = 'INSERT' THEN
      NEW.reviewed_at := COALESCE(NEW.reviewed_at, now());
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.reviewed_at := NULL;
  ELSE
    NEW.reviewed_at := OLD.reviewed_at;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.mapa_guard_seen_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role', 'supabase_admin') OR COALESCE(public.is_mapa_admin(), false) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.seen_at := NULL;
  ELSE
    NEW.seen_at := OLD.seen_at;
  END IF;
  RETURN NEW;
END $$;

-- Fonctions de declencheur : jamais appelees directement.
REVOKE ALL ON FUNCTION public.mapa_guard_reviewed_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mapa_guard_seen_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS mapa_guard_reviewed_at ON public.reviews;
CREATE TRIGGER mapa_guard_reviewed_at
  BEFORE INSERT OR UPDATE OF reviewed_at ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.mapa_guard_reviewed_at();

DROP TRIGGER IF EXISTS mapa_guard_seen_at ON public.leads;
CREATE TRIGGER mapa_guard_seen_at
  BEFORE INSERT OR UPDATE OF seen_at ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.mapa_guard_seen_at();

DROP TRIGGER IF EXISTS mapa_guard_seen_at ON public.arcova_waitlist;
CREATE TRIGGER mapa_guard_seen_at
  BEFORE INSERT OR UPDATE OF seen_at ON public.arcova_waitlist
  FOR EACH ROW EXECUTE FUNCTION public.mapa_guard_seen_at();

COMMIT;

-- Le site voit tout de suite les nouvelles colonnes.
NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- CONTROLE (seul tableau affiche, lecture seule) : OK ou A VERIFIER
-- ---------------------------------------------------------------------
WITH cols(ordre, tbl, col) AS (
  VALUES (1, 'reviews', 'reviewed_at'), (2, 'leads', 'seen_at'), (3, 'arcova_waitlist', 'seen_at')
),
elements(ordre, objet, existe, detail, conforme) AS (
  SELECT c.ordre,
         'colonne ' || c.tbl || '.' || c.col,
         i.column_name IS NOT NULL,
         COALESCE(i.data_type, 'absente') || CASE WHEN i.is_nullable = 'YES' THEN ', vide permis' ELSE '' END
           || CASE WHEN i.column_default IS NULL THEN ', vide par defaut' ELSE ', valeur par defaut : ' || i.column_default END,
         i.data_type = 'timestamp with time zone' AND i.is_nullable = 'YES' AND i.column_default IS NULL
  FROM cols c
  LEFT JOIN information_schema.columns i
    ON i.table_schema = 'public' AND i.table_name = c.tbl AND i.column_name = c.col
  UNION ALL
  SELECT 3 + c.ordre,
         'garde ' || c.tbl || '.' || c.col || ' (seul un administrateur ecrit)',
         t.oid IS NOT NULL,
         CASE WHEN t.oid IS NULL THEN 'absente' WHEN t.tgenabled = 'D' THEN 'desactivee' ELSE 'active' END,
         t.oid IS NOT NULL AND t.tgenabled <> 'D'
  FROM cols c
  LEFT JOIN pg_trigger t
    ON t.tgrelid = to_regclass('public.' || c.tbl)
   AND t.tgname = CASE WHEN c.col = 'reviewed_at' THEN 'mapa_guard_reviewed_at' ELSE 'mapa_guard_seen_at' END
   AND NOT t.tgisinternal
  UNION ALL
  SELECT 7, 'fonction is_mapa_admin (utilisee par la garde)',
         to_regprocedure('public.is_mapa_admin()') IS NOT NULL,
         CASE WHEN to_regprocedure('public.is_mapa_admin()') IS NOT NULL THEN 'presente' ELSE 'absente' END,
         to_regprocedure('public.is_mapa_admin()') IS NOT NULL
  UNION ALL
  SELECT 8, 'fonctions de garde fermees au public',
         to_regprocedure('public.mapa_guard_reviewed_at()') IS NOT NULL AND to_regprocedure('public.mapa_guard_seen_at()') IS NOT NULL,
         'appel direct impossible pour anon et authenticated',
         COALESCE(NOT has_function_privilege('anon', to_regprocedure('public.mapa_guard_reviewed_at()'), 'EXECUTE')
              AND NOT has_function_privilege('authenticated', to_regprocedure('public.mapa_guard_reviewed_at()'), 'EXECUTE')
              AND NOT has_function_privilege('anon', to_regprocedure('public.mapa_guard_seen_at()'), 'EXECUTE')
              AND NOT has_function_privilege('authenticated', to_regprocedure('public.mapa_guard_seen_at()'), 'EXECUTE'), false)
)
SELECT objet,
       CASE WHEN existe THEN 'oui' ELSE 'non' END AS existe,
       detail,
       CASE WHEN COALESCE(conforme, false) THEN 'OK' ELSE 'A VERIFIER' END AS resultat
FROM elements
ORDER BY COALESCE(conforme, false), ordre;

-- ---------------------------------------------------------------------
-- RETOUR ARRIERE (ne pas executer sauf decision). Le site revient a l'etat
-- d'avant : plus de garde. Les colonnes et leurs dates restent en place
-- (le site les ignore si on le souhaite en retirant le code de l'etape 1D).
--   DROP TRIGGER IF EXISTS mapa_guard_reviewed_at ON public.reviews;
--   DROP TRIGGER IF EXISTS mapa_guard_seen_at ON public.leads;
--   DROP TRIGGER IF EXISTS mapa_guard_seen_at ON public.arcova_waitlist;
--   DROP FUNCTION IF EXISTS public.mapa_guard_reviewed_at();
--   DROP FUNCTION IF EXISTS public.mapa_guard_seen_at();
-- ---------------------------------------------------------------------
