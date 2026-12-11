-- =====================================================================
-- SQL 54 : contact complet, controles automatiques, pack en un bouton
-- (11 dec. 2026).
-- A executer par Julien APRES le SQL 53, dans l'editeur SQL de Supabase.
-- Rejouable sans risque (IF NOT EXISTS, ADD COLUMN IF NOT EXISTS,
-- contraintes et regles supprimees puis recreees, une seule transaction).
-- Aucune donnee existante n'est modifiee : des colonnes nouvelles (vides)
-- et des tables nouvelles (vides).
--
-- Contenu :
--   1. Contacts : fiche complete (identite, piece, argent, societe) en UNE
--      colonne chiffree par le site (« f1: »), empreinte des champs utiles
--      aux controles (« h1: », ne permet pas de retrouver les valeurs),
--      client valide (date, par qui), validation retiree (date, motif),
--      extrait RBE depose (fichier chiffre, chemin sans nom), dernier
--      controle (date, etat).
--   2. crm_controles : chaque lancement des controles (codes seulement,
--      jamais de nom).
--   3. crm_sanctions_revues : correspondances classees (faux positif
--      automatique ou « Ce n'est pas lui », « C'est lui »), avec la
--      version de la liste.
--   4. crm_controles_manuels : presse (« Rien trouve », « A signaler » et
--      note chiffree), vigilance renforcee faite (pays, PPE).
--   5. crm_validations : registre des validations de client.
--   6. sanctions_entrees : orthographes, lieux de naissance, pieces et
--      motifs de chaque entree (donnees publiques des listes officielles),
--      pour afficher la fiche de l'entree a cote de celle du client.
--   7. Regles d'acces : administrateur seulement (is_mapa_admin()).
-- Controle final : un tableau, une ligne par point, OK ou ERREUR.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.is_mapa_admin()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'adresse_rue') THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 53 (fiche contact) et les fichiers de securite (is_mapa_admin).';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 1. Contacts
-- ---------------------------------------------------------------------
ALTER TABLE public.crm_contacts
  ADD COLUMN IF NOT EXISTS fiche_complete TEXT,
  ADD COLUMN IF NOT EXISTS empreinte_controle TEXT,
  ADD COLUMN IF NOT EXISTS valide_le TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS valide_par TEXT,
  ADD COLUMN IF NOT EXISTS validation_retiree_le TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS validation_retiree_motif TEXT,
  ADD COLUMN IF NOT EXISTS rbe_fichier_chemin TEXT,
  ADD COLUMN IF NOT EXISTS rbe_fichier_type TEXT,
  ADD COLUMN IF NOT EXISTS rbe_depose_le TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS dernier_controle_le TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS dernier_controle_etat TEXT;

ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_fiche_complete_chiffree;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_fiche_complete_chiffree
  CHECK (fiche_complete IS NULL OR fiche_complete LIKE 'f1:%');
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_empreinte_controle;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_empreinte_controle
  CHECK (empreinte_controle IS NULL OR empreinte_controle LIKE 'h1:%');
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_validation;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_validation
  CHECK ((valide_par IS NULL OR valide_par IN ('julien_brebion', 'frederic_mannis'))
         AND ((valide_le IS NULL) = (valide_par IS NULL))
         AND (validation_retiree_motif IS NULL OR validation_retiree_motif IN ('modification', 'nouvelle_liste', 'controle'))
         AND ((validation_retiree_le IS NULL) = (validation_retiree_motif IS NULL)));
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_rbe_fichier;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_rbe_fichier
  CHECK ((rbe_fichier_chemin IS NULL OR rbe_fichier_chemin ~ '^contacts/C-[0-9]{4}-[0-9]{4,}/rbe/[0-9a-f-]{36}\.enc$')
         AND (rbe_fichier_type IS NULL OR rbe_fichier_type IN ('application/pdf', 'image/jpeg', 'image/png'))
         AND ((rbe_fichier_chemin IS NULL) = (rbe_depose_le IS NULL)));
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_dernier_controle;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_dernier_controle
  CHECK (dernier_controle_etat IS NULL OR dernier_controle_etat IN ('ok', 'a_faire', 'bloquant'));
CREATE INDEX IF NOT EXISTS crm_contacts_valide_le ON public.crm_contacts (valide_le) WHERE valide_le IS NOT NULL;

-- ---------------------------------------------------------------------
-- 2. Lancements des controles (codes seulement)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_controles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  fait_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT NOT NULL,
  declencheur TEXT NOT NULL CHECK (declencheur IN ('bouton', 'modification', 'avant_acte', 'nouvelle_liste')),
  etat TEXT NOT NULL CHECK (etat IN ('ok', 'a_faire', 'bloquant')),
  -- Une ligne par controle : codes, references C-..., identifiants officiels des listes.
  lignes JSONB NOT NULL CHECK (jsonb_typeof(lignes) = 'array'),
  versions JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS crm_controles_contact ON public.crm_controles (contact_id, fait_le DESC);

-- ---------------------------------------------------------------------
-- 3. Correspondances de sanctions classees
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_sanctions_revues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  liste TEXT NOT NULL CHECK (liste IN ('ue', 'onu')),
  identifiant_source TEXT NOT NULL CHECK (char_length(identifiant_source) BETWEEN 1 AND 200),
  version_liste TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('faux_positif', 'confirme')),
  motif TEXT CHECK (motif IS NULL OR motif IN ('date_naissance_differente', 'nationalite_differente', 'lieu_naissance_different',
                                               'piece_differente', 'photo_differente', 'autre_element')),
  automatique BOOLEAN NOT NULL DEFAULT false,
  le TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT NOT NULL,
  -- Empreinte des donnees publiques de l'entree (noms, dates, nationalites)
  -- au moment de la decision : si l'entree change, « Ce n'est pas lui » est rouvert.
  empreinte_entree TEXT CHECK (empreinte_entree IS NULL OR empreinte_entree ~ '^[0-9a-f]{64}$'),
  CONSTRAINT crm_sanctions_revues_unique UNIQUE (contact_id, liste, identifiant_source),
  -- Un faux positif est toujours motive ; « C'est lui » n'est jamais automatique.
  CONSTRAINT crm_sanctions_revues_motif CHECK (decision <> 'faux_positif' OR motif IS NOT NULL),
  CONSTRAINT crm_sanctions_revues_confirme_manuel CHECK (decision <> 'confirme' OR NOT automatique)
);

ALTER TABLE public.crm_sanctions_revues ADD COLUMN IF NOT EXISTS empreinte_entree TEXT
  CHECK (empreinte_entree IS NULL OR empreinte_entree ~ '^[0-9a-f]{64}$');

-- ---------------------------------------------------------------------
-- 4. Controles faits a la main (presse, vigilance renforcee)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_controles_manuels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  controle TEXT NOT NULL CHECK (controle IN ('presse', 'vigilance_pays', 'vigilance_ppe')),
  resultat TEXT NOT NULL CHECK (resultat IN ('rien_trouve', 'a_signaler', 'fait')),
  note TEXT CHECK (note IS NULL OR note LIKE 'f1:%'),
  le TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT NOT NULL,
  -- Empreinte des champs utiles au moment de la reponse : un changement la rend caduque.
  empreinte TEXT CHECK (empreinte IS NULL OR empreinte LIKE 'h1:%'),
  CONSTRAINT crm_controles_manuels_unique UNIQUE (contact_id, controle),
  CONSTRAINT crm_controles_manuels_resultat CHECK (
    (controle = 'presse' AND resultat IN ('rien_trouve', 'a_signaler')) OR (controle <> 'presse' AND resultat = 'fait'))
);

-- ---------------------------------------------------------------------
-- 5. Registre des validations de client
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_validations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  valide_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  valide_par TEXT NOT NULL CHECK (valide_par IN ('julien_brebion', 'frederic_mannis')),
  saisi_par TEXT NOT NULL,
  controle_id UUID REFERENCES public.crm_controles (id) ON DELETE RESTRICT,
  retire_le TIMESTAMPTZ,
  retire_motif TEXT CHECK (retire_motif IS NULL OR retire_motif IN ('modification', 'nouvelle_liste', 'controle')),
  CONSTRAINT crm_validations_retrait CHECK ((retire_le IS NULL) = (retire_motif IS NULL))
);
CREATE INDEX IF NOT EXISTS crm_validations_contact ON public.crm_validations (contact_id, valide_le DESC);

-- ---------------------------------------------------------------------
-- 6. Entrees des listes de sanctions : details publics
-- ---------------------------------------------------------------------
ALTER TABLE public.sanctions_entrees
  ADD COLUMN IF NOT EXISTS noms TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS lieux_naissance TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS pieces TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS motifs TEXT;
CREATE INDEX IF NOT EXISTS sanctions_entrees_identifiant ON public.sanctions_entrees (liste_id, identifiant_source);

-- ---------------------------------------------------------------------
-- 7. Regles d'acces : administrateur seulement, rien pour le public.
--    Registre des validations : jamais supprime.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  p RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY['crm_controles', 'crm_sanctions_revues', 'crm_controles_manuels', 'crm_validations'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon', t);
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname LIKE 'mapa54_%' LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    EXECUTE format('CREATE POLICY mapa54_admin_tout ON public.%I FOR ALL TO authenticated USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()))', t);
  END LOOP;
  REVOKE DELETE, TRUNCATE ON public.crm_validations FROM authenticated;
  REVOKE DELETE, TRUNCATE ON public.crm_controles FROM authenticated;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- CONTROLE (seul tableau affiche, lecture seule) : OK ou ERREUR par point
-- ---------------------------------------------------------------------
WITH colonnes(ordre, tbl, col) AS (
  VALUES (1, 'crm_contacts', 'fiche_complete'), (2, 'crm_contacts', 'empreinte_controle'), (3, 'crm_contacts', 'valide_le'),
         (4, 'crm_contacts', 'valide_par'), (5, 'crm_contacts', 'validation_retiree_le'), (6, 'crm_contacts', 'rbe_fichier_chemin'),
         (7, 'crm_contacts', 'dernier_controle_le'), (8, 'sanctions_entrees', 'noms'), (9, 'sanctions_entrees', 'lieux_naissance'),
         (10, 'sanctions_entrees', 'pieces'), (11, 'sanctions_entrees', 'motifs')
),
points(ordre, point, ok, detail) AS (
  SELECT c.ordre, 'colonne ' || c.tbl || '.' || c.col,
         EXISTS (SELECT 1 FROM information_schema.columns x WHERE x.table_schema = 'public' AND x.table_name = c.tbl AND x.column_name = c.col),
         'ajoutee'
  FROM colonnes c
  UNION ALL
  SELECT 20 + n.i, 'table ' || n.tbl || ' : presente, RLS active, rien pour le public',
         k.oid IS NOT NULL AND k.relrowsecurity AND NOT has_table_privilege('anon', k.oid, 'SELECT') AND NOT has_table_privilege('anon', k.oid, 'INSERT'),
         CASE WHEN k.oid IS NULL THEN 'absente' WHEN NOT k.relrowsecurity THEN 'RLS non active' ELSE 'protegee' END
  FROM (VALUES (1, 'crm_controles'), (2, 'crm_sanctions_revues'), (3, 'crm_controles_manuels'), (4, 'crm_validations')) AS n(i, tbl)
  LEFT JOIN pg_class k ON k.oid = to_regclass('public.' || n.tbl)
  UNION ALL
  SELECT 30, 'regles des nouvelles tables : toutes reservees a is_mapa_admin()',
         (SELECT count(*) FROM pg_policies po WHERE po.schemaname = 'public'
            AND po.tablename IN ('crm_controles', 'crm_sanctions_revues', 'crm_controles_manuels', 'crm_validations')) = 4
         AND NOT EXISTS (SELECT 1 FROM pg_policies po WHERE po.schemaname = 'public'
            AND po.tablename IN ('crm_controles', 'crm_sanctions_revues', 'crm_controles_manuels', 'crm_validations')
            AND COALESCE(po.qual, '') || COALESCE(po.with_check, '') !~ 'is_mapa_admin'),
         '4 regles attendues'
  UNION ALL
  SELECT 31, 'fiche complete et note de presse : refus de toute valeur en clair (prefixe f1:)',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_contacts'::regclass AND k.conname = 'crm_contacts_fiche_complete_chiffree')
         AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = to_regclass('public.crm_controles_manuels') AND pg_get_constraintdef(k.oid) LIKE '%f1:%'),
         'contraintes'
  UNION ALL
  SELECT 32, 'validation : par Julien Brebion ou Frederic Mannis seulement (liste fermee)',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_contacts'::regclass AND k.conname = 'crm_contacts_validation')
         AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = to_regclass('public.crm_validations') AND pg_get_constraintdef(k.oid) LIKE '%frederic_mannis%'),
         'contraintes'
  UNION ALL
  SELECT 33, 'registre des validations et des controles : suppression retiree aux comptes connectes',
         NOT has_table_privilege('authenticated', 'public.crm_validations', 'DELETE')
         AND NOT has_table_privilege('authenticated', 'public.crm_controles', 'DELETE'),
         'droits'
  UNION ALL
  SELECT 34, 'extrait RBE : chemin de fichier chiffre sans nom (contacts/C-.../rbe/<uuid>.enc)',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_contacts'::regclass AND k.conname = 'crm_contacts_rbe_fichier'),
         'contrainte'
  UNION ALL
  SELECT 35, '« C''est lui » jamais automatique, faux positif toujours motive',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = to_regclass('public.crm_sanctions_revues') AND k.conname = 'crm_sanctions_revues_confirme_manuel')
         AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = to_regclass('public.crm_sanctions_revues') AND k.conname = 'crm_sanctions_revues_motif'),
         'contraintes'
  UNION ALL
  SELECT 36, '« Ce n''est pas lui » rouvert si l''entree de la liste change (empreinte de l''entree)',
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_sanctions_revues' AND column_name = 'empreinte_entree'),
         'colonne'
)
SELECT ordre, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat, detail
FROM points
ORDER BY ordre;

-- RETOUR ARRIERE (ne pas executer sauf decision ; tables vides seulement) :
--   DROP TABLE IF EXISTS public.crm_validations, public.crm_controles_manuels, public.crm_sanctions_revues, public.crm_controles RESTRICT;
--   ALTER TABLE public.sanctions_entrees DROP COLUMN IF EXISTS noms, DROP COLUMN IF EXISTS lieux_naissance, DROP COLUMN IF EXISTS pieces, DROP COLUMN IF EXISTS motifs;
--   ALTER TABLE public.crm_contacts DROP COLUMN IF EXISTS fiche_complete, DROP COLUMN IF EXISTS empreinte_controle, DROP COLUMN IF EXISTS valide_le,
--     DROP COLUMN IF EXISTS valide_par, DROP COLUMN IF EXISTS validation_retiree_le, DROP COLUMN IF EXISTS validation_retiree_motif,
--     DROP COLUMN IF EXISTS rbe_fichier_chemin, DROP COLUMN IF EXISTS rbe_fichier_type, DROP COLUMN IF EXISTS rbe_depose_le,
--     DROP COLUMN IF EXISTS dernier_controle_le, DROP COLUMN IF EXISTS dernier_controle_etat;
