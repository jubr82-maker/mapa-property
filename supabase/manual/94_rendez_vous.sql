-- =====================================================================
-- 94 AGENDA DE RENDEZ-VOUS
-- À exécuter par Julien après test local par Claude, après le SQL 93
-- MAPA Property. Ecrit le 2027-01-02. Pas encore execute, pas encore teste
-- sur une vraie base.
-- AJOUTE une seule table, public.rendez_vous. Ne modifie rien d'existant.
-- Rejouable. Sans ce script : la page Agenda dit que la mise a jour de la
-- base est a faire, et le reste de l'admin marche comme avant.
--
--   type et etat : listes fermees ;
--   debut et fin : avec fuseau (timestamptz) ;
--   lieu et note : textes courts, CHIFFRES par le site (ils peuvent porter
--     une adresse ou un nom) ; un texte en clair est refuse par la base ;
--   liens facultatifs vers un contact, un bien, une estimation, une affaire.
--
-- Acces : RLS active ; comptes connectes : administrateur avec double
-- authentification seulement (public.is_mapa_admin()) ; rien pour anon.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.is_mapa_admin()') IS NULL THEN
    RAISE EXCEPTION 'Fonction public.is_mapa_admin() absente : rien n''est fait.';
  END IF;
  IF to_regclass('public.crm_contacts') IS NULL OR to_regclass('public.crm_affaires') IS NULL THEN
    RAISE EXCEPTION 'Tables crm_contacts ou crm_affaires absentes : executer d''abord le SQL 49.';
  END IF;
  IF to_regclass('public.properties') IS NULL OR to_regclass('public.estimation_requests') IS NULL THEN
    RAISE EXCEPTION 'Tables properties ou estimation_requests absentes : rien n''est fait.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.rendez_vous (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CONSTRAINT rendez_vous_type_connu CHECK (type IN ('visite_estimation', 'visite_acquereur', 'signature_mandat', 'compromis', 'acte', 'appel', 'visioconference', 'autre')),
  etat text NOT NULL DEFAULT 'prevu' CONSTRAINT rendez_vous_etat_connu CHECK (etat IN ('prevu', 'fait', 'annule', 'reporte')),
  debut timestamptz NOT NULL,
  fin timestamptz NOT NULL,
  lieu text CONSTRAINT rendez_vous_lieu_chiffre CHECK ((lieu IS NULL OR lieu LIKE 'f1:%') AND char_length(lieu) <= 1000),
  note text CONSTRAINT rendez_vous_note_chiffree CHECK ((note IS NULL OR note LIKE 'f1:%') AND char_length(note) <= 2500),
  contact_id uuid REFERENCES public.crm_contacts(id) ON DELETE SET NULL,
  property_id uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  estimation_id uuid REFERENCES public.estimation_requests(id) ON DELETE SET NULL,
  affaire_id uuid REFERENCES public.crm_affaires(id) ON DELETE SET NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  maj_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rendez_vous_fin_apres_debut CHECK (fin > debut AND fin <= debut + interval '12 hours')
);
CREATE INDEX IF NOT EXISTS rendez_vous_debut_idx ON public.rendez_vous (debut);
CREATE INDEX IF NOT EXISTS rendez_vous_contact_idx ON public.rendez_vous (contact_id) WHERE contact_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS rendez_vous_bien_idx ON public.rendez_vous (property_id) WHERE property_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS rendez_vous_estimation_idx ON public.rendez_vous (estimation_id) WHERE estimation_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS rendez_vous_affaire_idx ON public.rendez_vous (affaire_id) WHERE affaire_id IS NOT NULL;

ALTER TABLE public.rendez_vous ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rendez_vous FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.rendez_vous TO authenticated;
-- Suppression : seulement par le serveur, pour l'effacement des donnees d'une personne.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rendez_vous TO service_role;

DROP POLICY IF EXISTS mapa94_admin_tout ON public.rendez_vous;
CREATE POLICY mapa94_admin_tout ON public.rendez_vous FOR ALL TO authenticated
  USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()));

COMMIT;

SELECT n || '. ' || point AS controle, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat, 'OK' AS attendu
FROM (
  SELECT 1 AS n, 'table rendez_vous presente' AS point, to_regclass('public.rendez_vous') IS NOT NULL AS ok
  UNION ALL SELECT 2, 'RLS active',
    COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.rendez_vous')), false)
  UNION ALL SELECT 3, 'une seule regle, reservee a is_mapa_admin()',
    (SELECT count(*) = 1 AND bool_and(roles = '{authenticated}' AND qual ILIKE '%is_mapa_admin()%' AND with_check ILIKE '%is_mapa_admin()%') FROM pg_policies WHERE schemaname = 'public' AND tablename = 'rendez_vous')
  UNION ALL SELECT 4, 'rien pour le public',
    NOT has_table_privilege('anon', 'public.rendez_vous', 'SELECT') AND NOT has_table_privilege('anon', 'public.rendez_vous', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.rendez_vous', 'UPDATE') AND NOT has_table_privilege('anon', 'public.rendez_vous', 'DELETE')
  UNION ALL SELECT 5, 'lecture et ecriture par le serveur',
    has_table_privilege('service_role', 'public.rendez_vous', 'SELECT') AND has_table_privilege('service_role', 'public.rendez_vous', 'INSERT') AND has_table_privilege('service_role', 'public.rendez_vous', 'UPDATE')
  UNION ALL SELECT 6, 'type, etat, fin et textes chiffres controles par la base',
    (SELECT count(*) = 5 FROM pg_constraint WHERE conrelid = to_regclass('public.rendez_vous') AND contype = 'c' AND conname IN ('rendez_vous_type_connu', 'rendez_vous_etat_connu', 'rendez_vous_lieu_chiffre', 'rendez_vous_note_chiffree', 'rendez_vous_fin_apres_debut'))
  UNION ALL SELECT 7, 'quatre liens facultatifs',
    (SELECT count(*) = 4 FROM pg_constraint WHERE conrelid = to_regclass('public.rendez_vous') AND contype = 'f')
) c
ORDER BY n;

-- RETOUR EN ARRIERE (tous les rendez-vous perdus) :
-- BEGIN;
-- DROP TABLE IF EXISTS public.rendez_vous;
-- COMMIT;
