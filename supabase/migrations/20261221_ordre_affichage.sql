-- MAPA Property : ordre d'affichage des biens (21 dec. 2026).
--
-- A COLLER ENTIER dans l'editeur SQL de Supabase par Julien, puis Run.
-- Jamais execute par le code ni par une session Claude.
--
-- CREE une seule table, public.ordre_affichage : la place de chaque bien dans
-- trois listes du site (accueil « a la une », page « Nos biens », page
-- off-market). Elle ne contient que des identifiants et des positions : ni
-- titre, ni prix, ni adresse, ni client.
--
-- Ne modifie NI properties, NI properties_offmarket, NI la vue
-- properties_offmarket_public. Rejouable sans risque : une seconde execution
-- garde les positions deja enregistrees.
--
-- Lecture : tout le monde (le site public trie ses listes avec).
-- Ecriture : admins seulement, public.is_mapa_admin(), meme regle que les
-- autres tables de l'admin (20260918_rls_admin_allowlist.sql).
-- Retour arriere : 20261221_ordre_affichage_ROLLBACK.sql.

BEGIN;

CREATE TABLE IF NOT EXISTS public.ordre_affichage (
  liste text NOT NULL,
  source text NOT NULL,
  item_id text NOT NULL,
  position integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ordre_affichage_pkey PRIMARY KEY (liste, source, item_id),
  CONSTRAINT ordre_affichage_liste_check CHECK (liste IN ('accueil', 'biens', 'offmarket')),
  CONSTRAINT ordre_affichage_source_check CHECK (source IN ('bien', 'offmarket'))
);

ALTER TABLE public.ordre_affichage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ordre_affichage_public_read" ON public.ordre_affichage;
CREATE POLICY "ordre_affichage_public_read"
  ON public.ordre_affichage FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "ordre_affichage_admin_all" ON public.ordre_affichage;
CREATE POLICY "ordre_affichage_admin_all"
  ON public.ordre_affichage FOR ALL
  TO authenticated
  USING (public.is_mapa_admin())
  WITH CHECK (public.is_mapa_admin());

REVOKE ALL ON public.ordre_affichage FROM anon, authenticated;
GRANT SELECT ON public.ordre_affichage TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ordre_affichage TO authenticated;

COMMIT;

-- L'interface de Supabase prend la nouvelle table en compte tout de suite.
NOTIFY pgrst, 'reload schema';

SELECT 'table ordre_affichage'::text AS controle,
       CASE WHEN to_regclass('public.ordre_affichage') IS NOT NULL THEN 'presente' ELSE 'absente' END::text AS etat;
