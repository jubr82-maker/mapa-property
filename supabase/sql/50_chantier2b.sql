-- =====================================================================
-- SQL 50 : chantier 2B (dec. 2026), ecrans du CRM et de la conformite.
-- A executer par Julien APRES le SQL 49, dans l'editeur SQL de Supabase.
-- Rejouable sans risque (IF NOT EXISTS, ADD COLUMN IF NOT EXISTS,
-- contraintes et regles supprimees puis recreees). Aucune donnee
-- existante n'est modifiee, sauf l'ajout de trois lignes de veille si
-- elles manquent.
--
-- Contenu :
--   1. Fond de l'ecran de chaque administrateur (admin_nav_prefs.fond)
--   2. Listes fermees nouvelles ou completees (journal : affaire, registre,
--      creation, modification, fusion, reprise)
--   3. Contacts : roles, recherche, prochaine action, consentement, fusion,
--      origine (reprise des demandes sans doublon), premiere ouverture
--   4. Historique des echanges (texte chiffre)
--   5. Fusions (annulables 30 jours) et doublons ecartes
--   6. Affaires : charge, cloture, controles avant signature
--   7. Dossiers : piece vue en original, origine des fonds
--   8. Filtrages : revue d'une correspondance (faux positif ou confirme)
--   9. Veille reglementaire : trois lignes de depart
--  10. Regles d'acces (RLS) des nouvelles tables
-- Controle final : un tableau, une ligne par point, OK ou ERREUR.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.crm_contacts') IS NULL OR to_regclass('public.admin_nav_prefs') IS NULL THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 47 (menu) et le SQL 49 (CRM et conformite).';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 2. Listes fermees (domaines). Meme forme que le SQL 49 : le test
--    scripts/test-chantier2a-sql.mts compare chaque liste au code.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  d RECORD;
  valeurs TEXT;
BEGIN
  FOR d IN SELECT * FROM (VALUES
    ('admin_fond_ecran', ARRAY['gris', 'blanc', 'perle', 'brume', 'sauge', 'rose']),
    ('crm_role_contact', ARRAY['acheteur', 'vendeur', 'locataire', 'bailleur', 'investisseur']),
    ('crm_projet', ARRAY['achat', 'location']),
    ('crm_type_echange', ARRAY['appel', 'email_envoye', 'email_recu', 'visite', 'rendez_vous', 'demande', 'note', 'action_faite', 'documents_envoyes', 'fusion', 'reprise']),
    ('crm_origine_reprise', ARRAY['leads', 'estimations', 'mandats']),
    ('kyc_revue_filtrage', ARRAY['faux_positif', 'confirme']),
    ('journal_objet', ARRAY['dossier', 'piece', 'alerte', 'contact', 'export_registres', 'envoi_documents', 'affaire', 'registre']),
    ('journal_action', ARRAY['ouverture', 'telechargement', 'export', 'envoi', 'refus', 'creation', 'modification', 'fusion', 'reprise'])
  ) AS t(nom, vals) LOOP
    SELECT string_agg(quote_literal(v), ', ') INTO valeurs FROM unnest(d.vals) AS v;
    IF to_regtype('public.' || d.nom) IS NULL THEN
      EXECUTE format('CREATE DOMAIN public.%I AS text CONSTRAINT %I CHECK (VALUE IN (%s))', d.nom, d.nom || '_valeurs', valeurs);
    ELSE
      EXECUTE format('ALTER DOMAIN public.%I DROP CONSTRAINT IF EXISTS %I', d.nom, d.nom || '_valeurs');
      EXECUTE format('ALTER DOMAIN public.%I ADD CONSTRAINT %I CHECK (VALUE IN (%s))', d.nom, d.nom || '_valeurs', valeurs);
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 1. Fond de l'ecran (un par administrateur, meme ligne que l'ordre du menu)
-- ---------------------------------------------------------------------
ALTER TABLE public.admin_nav_prefs ADD COLUMN IF NOT EXISTS fond public.admin_fond_ecran;

-- ---------------------------------------------------------------------
-- 3. Contacts
-- ---------------------------------------------------------------------
ALTER TABLE public.crm_contacts
  ADD COLUMN IF NOT EXISTS roles TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS projet public.crm_projet,
  ADD COLUMN IF NOT EXISTS types_bien TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS communes TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS chambres_min INTEGER,
  ADD COLUMN IF NOT EXISTS budget_min NUMERIC(14,2),
  ADD COLUMN IF NOT EXISTS budget_max NUMERIC(14,2),
  ADD COLUMN IF NOT EXISTS options_bien TEXT[] NOT NULL DEFAULT '{}',
  -- Prochaine action : texte chiffre par le site (peut citer une personne).
  ADD COLUMN IF NOT EXISTS prochaine_action TEXT,
  ADD COLUMN IF NOT EXISTS prochaine_action_le TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS consentement_offres BOOLEAN,
  ADD COLUMN IF NOT EXISTS consentement_le DATE,
  ADD COLUMN IF NOT EXISTS reference_externe TEXT,
  ADD COLUMN IF NOT EXISTS charge_par TEXT,
  ADD COLUMN IF NOT EXISTS premiere_ouverture_le TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS dernier_echange_le TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS fusionne_dans UUID REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS fusionne_le TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS origine_table public.crm_origine_reprise,
  ADD COLUMN IF NOT EXISTS origine_id TEXT;

ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_roles_liste;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_roles_liste
  CHECK (roles <@ ARRAY['acheteur', 'vendeur', 'locataire', 'bailleur', 'investisseur']::text[]);
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_types_bien_liste;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_types_bien_liste
  CHECK (types_bien <@ ARRAY['maison', 'appartement', 'terrain', 'bureau', 'commerce', 'immeuble']::text[]);
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_options_liste;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_options_liste
  CHECK (options_bien <@ ARRAY['jardin', 'terrasse', 'balcon', 'garage', 'parking', 'ascenseur', 'cave', 'piscine']::text[]);
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_communes_bornees;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_communes_bornees
  CHECK (cardinality(communes) <= 30 AND array_to_string(communes, '') !~ '[<>{}]');
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_budget;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_budget
  CHECK ((budget_min IS NULL OR budget_min >= 0) AND (budget_max IS NULL OR budget_max >= 0)
         AND (budget_min IS NULL OR budget_max IS NULL OR budget_min <= budget_max)
         AND (chambres_min IS NULL OR chambres_min BETWEEN 0 AND 20));
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_prochaine_action_chiffree;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_prochaine_action_chiffree
  CHECK (prochaine_action IS NULL OR prochaine_action LIKE 'f1:%');
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_reference_externe;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_reference_externe
  CHECK (reference_externe IS NULL OR reference_externe ~ '^[A-Za-z0-9][A-Za-z0-9_./-]{0,59}$');
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_pas_fusion_soi;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_pas_fusion_soi
  CHECK (fusionne_dans IS NULL OR fusionne_dans <> id);
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_origine;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_origine
  CHECK ((origine_table IS NULL) = (origine_id IS NULL) AND (origine_id IS NULL OR length(origine_id) <= 64));
-- Reprise des demandes : une demande ne cree jamais deux contacts.
CREATE UNIQUE INDEX IF NOT EXISTS crm_contacts_origine_unique ON public.crm_contacts (origine_table, origine_id) WHERE origine_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS crm_contacts_prochaine_action_le ON public.crm_contacts (prochaine_action_le) WHERE prochaine_action_le IS NOT NULL;
CREATE INDEX IF NOT EXISTS crm_contacts_fusionne_dans ON public.crm_contacts (fusionne_dans) WHERE fusionne_dans IS NOT NULL;

-- ---------------------------------------------------------------------
-- 4. Historique des echanges d'un contact
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_historique (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  le TIMESTAMPTZ NOT NULL DEFAULT now(),
  type_echange public.crm_type_echange NOT NULL,
  -- Texte chiffre par le site, jamais en clair.
  texte TEXT CHECK (texte IS NULL OR texte LIKE 'f1:%'),
  par TEXT NOT NULL,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_historique_contact ON public.crm_historique (contact_id, le DESC);

-- ---------------------------------------------------------------------
-- 5. Fusions et doublons ecartes
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_fusions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  garde_id UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  absorbe_id UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  -- Etat des deux fiches avant la fusion (champs deja chiffres, copies tels quels).
  avant_garde JSONB NOT NULL,
  avant_absorbe JSONB NOT NULL,
  -- Lignes rattachees a la fiche gardee pendant la fusion (remises en place si annulation).
  parties_deplacees UUID[] NOT NULL DEFAULT '{}',
  historique_deplace UUID[] NOT NULL DEFAULT '{}',
  fusionne_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  annulable_jusqu TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '30 days'),
  annulee_le TIMESTAMPTZ,
  par TEXT NOT NULL,
  CONSTRAINT crm_fusions_distincts CHECK (garde_id <> absorbe_id)
);
CREATE INDEX IF NOT EXISTS crm_fusions_garde ON public.crm_fusions (garde_id);
CREATE INDEX IF NOT EXISTS crm_fusions_absorbe ON public.crm_fusions (absorbe_id);

CREATE TABLE IF NOT EXISTS public.crm_doublons_ecartes (
  contact_a UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  contact_b UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  ecarte_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT NOT NULL,
  PRIMARY KEY (contact_a, contact_b),
  -- Toujours rangee dans le meme ordre : une paire, une seule ligne.
  CONSTRAINT crm_doublons_ecartes_ordre CHECK (contact_a < contact_b)
);

-- ---------------------------------------------------------------------
-- 6. Affaires
-- ---------------------------------------------------------------------
ALTER TABLE public.crm_affaires
  ADD COLUMN IF NOT EXISTS charge_par TEXT,
  ADD COLUMN IF NOT EXISTS date_acte DATE,
  ADD COLUMN IF NOT EXISTS fin_relation DATE,
  ADD COLUMN IF NOT EXISTS prix_conforme_marche BOOLEAN,
  ADD COLUMN IF NOT EXISTS flux_paiement_coherents BOOLEAN;

-- ---------------------------------------------------------------------
-- 7. Dossiers de conformite
-- ---------------------------------------------------------------------
ALTER TABLE public.kyc_dossiers
  ADD COLUMN IF NOT EXISTS piece_vue_original_le DATE,
  ADD COLUMN IF NOT EXISTS e_compte_payeur_au_nom BOOLEAN,
  ADD COLUMN IF NOT EXISTS e_coherence BOOLEAN;

-- ---------------------------------------------------------------------
-- 8. Filtrages : revue d'une correspondance a examiner
-- ---------------------------------------------------------------------
ALTER TABLE public.kyc_filtrages
  ADD COLUMN IF NOT EXISTS revue public.kyc_revue_filtrage,
  ADD COLUMN IF NOT EXISTS revue_le TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revue_par TEXT;
ALTER TABLE public.kyc_filtrages DROP CONSTRAINT IF EXISTS kyc_filtrages_revue;
ALTER TABLE public.kyc_filtrages ADD CONSTRAINT kyc_filtrages_revue
  CHECK (revue IS NULL
         OR (revue_le IS NOT NULL AND revue_par IS NOT NULL
             AND ((revue = 'faux_positif' AND resultat = 'aucune_correspondance') OR (revue = 'confirme' AND resultat = 'confirmee'))));

-- ---------------------------------------------------------------------
-- 9. Veille reglementaire : lignes de depart (ajoutees si absentes)
-- ---------------------------------------------------------------------
INSERT INTO public.registre_veille (date_veille, source, texte_reference, resume, impact, action_prevue)
SELECT v.d, v.s, v.t, v.r, v.i, v.a
FROM (VALUES
  ('2026-12-10'::date, 'Journal officiel de l''Union européenne', 'Règlement (UE) 2024/1624, applicable le 10 juillet 2027',
   'Paiement en espèces plafonné à 10 000 €, identification dès 3 000 € payés en espèces.', 'Politique et questionnaire à adapter.', 'À intégrer'),
  ('2026-12-10'::date, 'AED', 'Circulaire AED 792 quater du 26 janvier 2026',
   'Identification et vérification, dont l''identification à distance.', 'Procédure d''identification à relire.', 'À relire'),
  ('2026-12-10'::date, 'GAFI', 'Listes du GAFI, octobre 2026',
   'Pays à haut risque et pays sous surveillance renforcée, mis à jour trois fois par an.', 'Signal « pays à haut risque ».', 'Intégrées')
) AS v(d, s, t, r, i, a)
WHERE NOT EXISTS (SELECT 1 FROM public.registre_veille x WHERE x.texte_reference = v.t);

-- ---------------------------------------------------------------------
-- 10. Regles d'acces des nouvelles tables : administrateur seulement
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  p RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY['crm_historique', 'crm_fusions', 'crm_doublons_ecartes'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon', t);
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname LIKE 'mapa50_%' LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    EXECUTE format('CREATE POLICY mapa50_admin_tout ON public.%I FOR ALL TO authenticated USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()))', t);
  END LOOP;
END $$;

COMMIT;

-- Le site voit tout de suite les nouvelles colonnes.
NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- CONTROLE (seul tableau affiche, lecture seule) : OK ou ERREUR par point
-- ---------------------------------------------------------------------
WITH colonnes_attendues(ordre, tbl, col) AS (
  VALUES (1, 'admin_nav_prefs', 'fond'),
         (2, 'crm_contacts', 'roles'), (3, 'crm_contacts', 'prochaine_action'), (4, 'crm_contacts', 'prochaine_action_le'),
         (5, 'crm_contacts', 'communes'), (6, 'crm_contacts', 'fusionne_dans'), (7, 'crm_contacts', 'origine_id'),
         (8, 'crm_contacts', 'premiere_ouverture_le'), (9, 'crm_affaires', 'date_acte'), (10, 'crm_affaires', 'charge_par'),
         (11, 'kyc_dossiers', 'piece_vue_original_le'), (12, 'kyc_filtrages', 'revue')
),
points(ordre, point, ok, detail) AS (
  SELECT c.ordre, 'colonne ' || c.tbl || '.' || c.col,
         EXISTS (SELECT 1 FROM information_schema.columns x WHERE x.table_schema = 'public' AND x.table_name = c.tbl AND x.column_name = c.col),
         'ajoutee'
  FROM colonnes_attendues c
  UNION ALL
  SELECT 20 + n.i, 'table ' || n.tbl || ' : presente, RLS active, rien pour le public',
         k.oid IS NOT NULL AND k.relrowsecurity AND NOT has_table_privilege('anon', k.oid, 'SELECT'),
         CASE WHEN k.oid IS NULL THEN 'absente' WHEN NOT k.relrowsecurity THEN 'RLS non active' ELSE 'protegee' END
  FROM (VALUES (1, 'crm_historique'), (2, 'crm_fusions'), (3, 'crm_doublons_ecartes')) AS n(i, tbl)
  LEFT JOIN pg_class k ON k.oid = to_regclass('public.' || n.tbl)
  UNION ALL
  SELECT 30, 'regles des nouvelles tables : toutes reservees a is_mapa_admin()',
         (SELECT count(*) FROM pg_policies po WHERE po.schemaname = 'public' AND po.tablename IN ('crm_historique', 'crm_fusions', 'crm_doublons_ecartes')
            AND po.qual ~ 'is_mapa_admin') = 3
         AND NOT EXISTS (SELECT 1 FROM pg_policies po WHERE po.schemaname = 'public' AND po.tablename IN ('crm_historique', 'crm_fusions', 'crm_doublons_ecartes')
            AND COALESCE(po.qual, '') || COALESCE(po.with_check, '') !~ 'is_mapa_admin'),
         '3 regles attendues'
  UNION ALL
  SELECT 31, 'listes fermees : 6 nouveaux domaines presents',
         (SELECT count(*) FROM pg_type ty JOIN pg_namespace n ON n.oid = ty.typnamespace
          WHERE n.nspname = 'public' AND ty.typtype = 'd'
            AND ty.typname IN ('admin_fond_ecran', 'crm_role_contact', 'crm_projet', 'crm_type_echange', 'crm_origine_reprise', 'kyc_revue_filtrage')) = 6,
         'domaines'
  UNION ALL
  SELECT 32, 'journal : objets affaire et registre, actions creation a reprise acceptes',
         EXISTS (SELECT 1 FROM pg_constraint k JOIN pg_type ty ON ty.oid = k.contypid WHERE ty.typname = 'journal_objet' AND pg_get_constraintdef(k.oid) LIKE '%registre%')
         AND EXISTS (SELECT 1 FROM pg_constraint k JOIN pg_type ty ON ty.oid = k.contypid WHERE ty.typname = 'journal_action' AND pg_get_constraintdef(k.oid) LIKE '%reprise%'),
         'domaines completes'
  UNION ALL
  SELECT 33, 'champs personnels nouveaux : refus de toute valeur en clair (prefixe f1:)',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = to_regclass('public.crm_contacts') AND k.conname = 'crm_contacts_prochaine_action_chiffree')
         AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = to_regclass('public.crm_historique') AND k.contype = 'c' AND pg_get_constraintdef(k.oid) LIKE '%f1:%'),
         'prochaine action et historique'
  UNION ALL
  SELECT 34, 'reprise des demandes : une demande ne cree qu''un seul contact',
         to_regclass('public.crm_contacts_origine_unique') IS NOT NULL,
         'index crm_contacts_origine_unique'
  UNION ALL
  SELECT 35, 'veille reglementaire : trois lignes de depart presentes',
         (SELECT count(*) FROM public.registre_veille WHERE texte_reference IN (
            'Règlement (UE) 2024/1624, applicable le 10 juillet 2027', 'Circulaire AED 792 quater du 26 janvier 2026', 'Listes du GAFI, octobre 2026')) = 3,
         (SELECT count(*) FROM public.registre_veille)::text || ' ligne(s) au registre'
  UNION ALL
  SELECT 36, 'fond de l''ecran : valeur hors liste refusee',
         EXISTS (SELECT 1 FROM pg_constraint k JOIN pg_type ty ON ty.oid = k.contypid WHERE ty.typname = 'admin_fond_ecran' AND pg_get_constraintdef(k.oid) LIKE '%rose%'),
         'domaine admin_fond_ecran'
)
SELECT ordre, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat, detail
FROM points
ORDER BY ordre;

-- RETOUR ARRIERE (ne pas executer sauf decision ; tables vides seulement) :
--   DROP TABLE IF EXISTS public.crm_doublons_ecartes, public.crm_fusions, public.crm_historique RESTRICT;
--   ALTER TABLE public.admin_nav_prefs DROP COLUMN IF EXISTS fond;
--   (les colonnes ajoutees aux tables du SQL 49 peuvent rester : le site les ignore sans ce chantier)
