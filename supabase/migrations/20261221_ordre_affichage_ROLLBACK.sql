-- Retour arriere de 20261221_ordre_affichage.sql.
-- A executer par Julien dans l'editeur SQL de Supabase, seulement pour
-- retirer completement le tri manuel : les positions enregistrees sont perdues.
-- Aucun bien n'est touche. Le site reprend l'ordre d'avant.

BEGIN;

DROP TABLE IF EXISTS public.ordre_affichage;

COMMIT;

NOTIFY pgrst, 'reload schema';
