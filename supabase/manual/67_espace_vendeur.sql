-- =====================================================================
-- SQL 67 : espace vendeur par lien personnel (25 dec. 2026).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 66.
-- Strictement additif et rejouable. Sans ce script : la page de gestion dit
-- que la mise a jour de la base est a faire, aucun lien ne peut etre cree et
-- la page du vendeur repond « lien non valable ».
--
--   1. vendeur_acces : un lien par vendeur et par bien, rattache a UNE
--      affaire en cours du bien (crm_affaires, le vendeur en est partie) et
--      au type de mandat du bien a sa creation (26 dec. 2026). Mandat
--      change ou termine : lien coupe (raison « mandat ») et alerte dans
--      l'admin jusqu'a ce que Julien l'ait vue. Seule l'empreinte SHA-256 du
--      jeton est gardee, avec une date de fin et une revocation.
--   2. vendeur_etapes : prochaine etape affichee au vendeur.
--   3. vendeur_visites : visites prevues et faites, avis relu par Julien
--      avant d'etre montre. Aucune colonne pour l'identite du visiteur.
--   4. vendeur_vues_immotop : releve fait a la main, avec sa date.
--   5. vendeur_demandes : action demandee, valable apres confirmation par
--      e-mail seulement.
-- Tables reservees au serveur : RLS active, aucune regle.
-- Controle final : 8 lignes OK attendues.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.properties') IS NULL THEN
    RAISE EXCEPTION 'Table properties absente.';
  END IF;
  IF to_regclass('public.crm_contacts') IS NULL THEN
    RAISE EXCEPTION 'Table crm_contacts absente : executer d''abord le SQL 49.';
  END IF;
  IF to_regclass('public.crm_affaires') IS NULL OR to_regclass('public.crm_parties') IS NULL THEN
    RAISE EXCEPTION 'Tables crm_affaires ou crm_parties absentes : executer d''abord le SQL 49.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.vendeur_acces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES public.crm_contacts(id) ON DELETE CASCADE,
  mandat TEXT NOT NULL CHECK (length(mandat) BETWEEN 1 AND 40),
  affaire_id UUID NOT NULL REFERENCES public.crm_affaires(id) ON DELETE CASCADE,
  empreinte TEXT NOT NULL UNIQUE CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  cree_par TEXT,
  expire_le TIMESTAMPTZ NOT NULL,
  revoque_le TIMESTAMPTZ,
  revoque_par TEXT,
  revoque_raison TEXT CHECK (revoque_raison IS NULL OR revoque_raison IN ('manuel', 'remplace', 'mandat')),
  alerte_vue_le TIMESTAMPTZ,
  alerte_vue_par TEXT,
  dernier_acces_le TIMESTAMPTZ
);
-- Rejouable : colonne ajoutee si la table existait deja sans elle (les liens
-- d'avant restent sans mandat, donc sans valeur ; en creer de nouveaux).
ALTER TABLE public.vendeur_acces ADD COLUMN IF NOT EXISTS mandat TEXT CHECK (mandat IS NULL OR length(mandat) BETWEEN 1 AND 40);
-- Idem pour l'affaire (liens d'avant sans affaire : sans valeur).
ALTER TABLE public.vendeur_acces ADD COLUMN IF NOT EXISTS affaire_id UUID REFERENCES public.crm_affaires(id) ON DELETE CASCADE;
ALTER TABLE public.vendeur_acces ADD COLUMN IF NOT EXISTS revoque_raison TEXT CHECK (revoque_raison IS NULL OR revoque_raison IN ('manuel', 'remplace', 'mandat'));
ALTER TABLE public.vendeur_acces ADD COLUMN IF NOT EXISTS alerte_vue_le TIMESTAMPTZ;
ALTER TABLE public.vendeur_acces ADD COLUMN IF NOT EXISTS alerte_vue_par TEXT;
CREATE INDEX IF NOT EXISTS vendeur_acces_bien ON public.vendeur_acces (property_id);
CREATE INDEX IF NOT EXISTS vendeur_acces_contact ON public.vendeur_acces (contact_id);
CREATE INDEX IF NOT EXISTS vendeur_acces_affaire ON public.vendeur_acces (affaire_id);

CREATE TABLE IF NOT EXISTS public.vendeur_etapes (
  property_id UUID PRIMARY KEY REFERENCES public.properties(id) ON DELETE CASCADE,
  texte TEXT NOT NULL CHECK (length(texte) BETWEEN 1 AND 300),
  prevue_le DATE,
  modifiee_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT
);

CREATE TABLE IF NOT EXISTS public.vendeur_visites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  visite_le TIMESTAMPTZ NOT NULL,
  statut TEXT NOT NULL DEFAULT 'prevue' CHECK (statut IN ('prevue', 'faite', 'annulee')),
  avis TEXT CHECK (avis IS NULL OR length(avis) <= 1000),
  avis_montre_le TIMESTAMPTZ,
  avis_montre_par TEXT,
  creee_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT,
  CONSTRAINT vendeur_visites_avis_montre CHECK (avis_montre_le IS NULL OR avis IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS vendeur_visites_bien ON public.vendeur_visites (property_id, visite_le);

CREATE TABLE IF NOT EXISTS public.vendeur_vues_immotop (
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  releve_le DATE NOT NULL,
  vues INTEGER NOT NULL CHECK (vues BETWEEN 0 AND 1000000),
  saisi_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT,
  PRIMARY KEY (property_id, releve_le)
);

CREATE TABLE IF NOT EXISTS public.vendeur_demandes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  acces_id UUID NOT NULL REFERENCES public.vendeur_acces(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('rappel', 'prix', 'photos', 'visites')),
  empreinte TEXT NOT NULL UNIQUE CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  creee_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  expire_le TIMESTAMPTZ NOT NULL,
  confirmee_le TIMESTAMPTZ,
  traitee_le TIMESTAMPTZ,
  traitee_par TEXT
);
CREATE INDEX IF NOT EXISTS vendeur_demandes_acces ON public.vendeur_demandes (acces_id);

ALTER TABLE public.vendeur_acces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendeur_etapes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendeur_visites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendeur_vues_immotop ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendeur_demandes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vendeur_acces, public.vendeur_etapes, public.vendeur_visites, public.vendeur_vues_immotop, public.vendeur_demandes FROM PUBLIC, anon, authenticated;

COMMIT;

SELECT n, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat
FROM (
  SELECT 1 AS n, 'cinq tables de l''espace vendeur' AS point,
    (SELECT count(*) = 5 FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('vendeur_acces', 'vendeur_etapes', 'vendeur_visites', 'vendeur_vues_immotop', 'vendeur_demandes')) AS ok
  UNION ALL SELECT 2, 'RLS active sur les cinq tables',
    (SELECT count(*) = 5 FROM pg_class WHERE relrowsecurity AND oid IN ('public.vendeur_acces'::regclass, 'public.vendeur_etapes'::regclass, 'public.vendeur_visites'::regclass, 'public.vendeur_vues_immotop'::regclass, 'public.vendeur_demandes'::regclass))
  UNION ALL SELECT 3, 'aucune regle d''acces public',
    (SELECT count(*) = 0 FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('vendeur_acces', 'vendeur_etapes', 'vendeur_visites', 'vendeur_vues_immotop', 'vendeur_demandes'))
  UNION ALL SELECT 4, 'rien pour le public ni les comptes connectes',
    NOT has_table_privilege('anon', 'public.vendeur_acces', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.vendeur_acces', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.vendeur_visites', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.vendeur_visites', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.vendeur_demandes', 'INSERT') AND NOT has_table_privilege('authenticated', 'public.vendeur_demandes', 'INSERT')
  UNION ALL SELECT 5, 'jeton jamais garde en clair (empreinte seule)',
    NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('vendeur_acces', 'vendeur_demandes') AND column_name IN ('jeton', 'token'))
  UNION ALL SELECT 6, 'lien rattache au mandat du bien',
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'vendeur_acces' AND column_name = 'mandat')
  UNION ALL SELECT 7, 'lien rattache a une affaire du bien',
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'vendeur_acces' AND column_name = 'affaire_id')
  UNION ALL SELECT 8, 'raison de la coupure et alerte',
    (SELECT count(*) = 3 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'vendeur_acces' AND column_name IN ('revoque_raison', 'alerte_vue_le', 'alerte_vue_par'))
) t
ORDER BY n;

-- RETOUR EN ARRIERE (liens, visites, avis et releves perdus) :
-- BEGIN;
-- DROP TABLE IF EXISTS public.vendeur_demandes;
-- DROP TABLE IF EXISTS public.vendeur_vues_immotop;
-- DROP TABLE IF EXISTS public.vendeur_visites;
-- DROP TABLE IF EXISTS public.vendeur_etapes;
-- DROP TABLE IF EXISTS public.vendeur_acces;
-- COMMIT;
