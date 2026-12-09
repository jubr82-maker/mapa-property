-- =====================================================================
-- 49b : test d'attaque de la conformite (chantier 2A, dec. 2026).
-- A lancer par Julien APRES le fichier 49, dans l'editeur SQL de Supabase.
-- Rien n'est garde : le test se termine VOLONTAIREMENT par un message
-- d'erreur « FIN DU TEST » qui affiche les resultats et annule tout (lignes
-- d'essai et numeros de reference compris).
-- Resultat attendu : le message d'erreur liste les points 1 a 8, tous a OK.
--
-- Points verifies directement dans la base (regles d'acces RLS) :
--   1. un visiteur (anon) ne lit rien ;
--   2. un compte connecte hors liste admin ne lit rien ;
--   3. un admin sans le code a 6 chiffres (aal1) ne lit rien ;
--   4. un admin en aal2 qui n'est ni responsable ni suppleant lit les
--      dossiers mais PAS les alertes ;
--   5. le suppleant (j.brebion, aal2) lit l'alerte ;
--   6. le journal refuse toute modification, meme par un admin ;
--   7. un envoi de documents vers une autre adresse que celle de Julien
--      est refuse ;
--   8. un nom en clair est refuse dans un champ personnel.
-- =====================================================================

CREATE OR REPLACE FUNCTION pg_temp.compter(role_bd TEXT, claims TEXT, tbl TEXT) RETURNS TEXT
LANGUAGE plpgsql AS $$
DECLARE
  n BIGINT;
BEGIN
  PERFORM set_config('request.jwt.claims', COALESCE(claims, ''), true);
  EXECUTE format('SET LOCAL ROLE %I', role_bd);
  BEGIN
    EXECUTE format('SELECT count(*) FROM public.%I', tbl) INTO n;
  EXCEPTION WHEN insufficient_privilege THEN
    n := NULL;
  END;
  RESET ROLE;
  RETURN COALESCE(n::TEXT, 'refuse');
END $$;

DO $$
DECLARE
  tables TEXT[] := ARRAY['crm_contacts', 'crm_affaires', 'crm_parties', 'kyc_dossiers', 'kyc_beneficiaires', 'kyc_pieces',
                         'kyc_filtrages', 'sanctions_listes', 'sanctions_entrees', 'kyc_alertes', 'conformite_reglages',
                         'registre_formations', 'registre_controles_internes', 'registre_demandes_autorites',
                         'registre_incidents_donnees', 'registre_veille', 'registre_reprise_dossiers',
                         'journal_acces_conformite', 'envois_documents_client', 'conformite_compteurs'];
  intrus TEXT := '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated","email":"intrus@example.test","aal":"aal2"}';
  admin_aal1 TEXT := '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated","email":"admin@mapagroup.org","aal":"aal1"}';
  admin_aal2 TEXT := '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated","email":"admin@mapagroup.org","aal":"aal2"}';
  suppleant TEXT := '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated","email":"j.brebion@mapagroup.org","aal":"aal2"}';
  t TEXT;
  r TEXT;
  fuites TEXT := '';
  responsable TEXT;
  res TEXT := '';
  v_contact UUID; v_affaire UUID; v_partie UUID; v_dossier UUID;
BEGIN
  -- Lignes d'essai (annulees par l'erreur finale).
  INSERT INTO public.crm_contacts (type_contact, nom) VALUES ('personne_physique', 'f1:essai') RETURNING id INTO v_contact;
  INSERT INTO public.crm_affaires (type_affaire, prix) VALUES ('vente', 100000) RETURNING id INTO v_affaire;
  INSERT INTO public.crm_parties (affaire_id, contact_id, role) VALUES (v_affaire, v_contact, 'acquereur') RETURNING id INTO v_partie;
  INSERT INTO public.kyc_dossiers (partie_id) VALUES (v_partie) RETURNING id INTO v_dossier;
  INSERT INTO public.kyc_alertes (signale_par, dossier_id, affaire_id) VALUES ('essai', v_dossier, v_affaire);
  INSERT INTO public.journal_acces_conformite (qui, objet, action) VALUES ('essai', 'dossier', 'ouverture');

  -- 1. anon
  fuites := '';
  FOREACH t IN ARRAY tables LOOP
    r := pg_temp.compter('anon', NULL, t);
    IF r NOT IN ('refuse', '0') THEN fuites := fuites || t || '=' || r || ' '; END IF;
  END LOOP;
  res := res || E'\n' || '1. ' || 'visiteur (anon) : aucune lecture' || ' : ' || CASE WHEN fuites = '' THEN 'OK' ELSE 'ERREUR ' || fuites END;

  -- 2. compte connecte hors liste
  fuites := '';
  FOREACH t IN ARRAY tables LOOP
    r := pg_temp.compter('authenticated', intrus, t);
    IF r NOT IN ('refuse', '0') THEN fuites := fuites || t || '=' || r || ' '; END IF;
  END LOOP;
  res := res || E'\n' || '2. ' || 'compte hors liste admin : aucune lecture' || ' : ' || CASE WHEN fuites = '' THEN 'OK' ELSE 'ERREUR ' || fuites END;

  -- 3. admin sans code (aal1)
  fuites := '';
  FOREACH t IN ARRAY tables LOOP
    r := pg_temp.compter('authenticated', admin_aal1, t);
    IF r NOT IN ('refuse', '0') THEN fuites := fuites || t || '=' || r || ' '; END IF;
  END LOOP;
  res := res || E'\n' || '3. ' || 'admin sans code a 6 chiffres (aal1) : aucune lecture' || ' : ' || CASE WHEN fuites = '' THEN 'OK' ELSE 'ERREUR ' || fuites END;

  -- 4. admin aal2 non responsable : dossiers oui, alertes non.
  SELECT lower(COALESCE(responsable_email, '')) INTO responsable FROM public.conformite_reglages WHERE id = 1;
  IF responsable = 'admin@mapagroup.org' THEN
    res := res || E'\n' || '4. ' || 'admin non responsable : alertes invisibles' || ' : ' || 'SANS OBJET (admin@ est le responsable)';
  ELSE
    res := res || E'\n' || '4. ' || 'admin non responsable : dossiers visibles, alertes invisibles' || ' : ' ||
      CASE WHEN pg_temp.compter('authenticated', admin_aal2, 'kyc_dossiers') NOT IN ('refuse', '0')
            AND pg_temp.compter('authenticated', admin_aal2, 'kyc_alertes') IN ('refuse', '0')
           THEN 'OK' ELSE 'ERREUR alertes=' || pg_temp.compter('authenticated', admin_aal2, 'kyc_alertes') END;
  END IF;

  -- 5. suppleant : alerte lisible.
  res := res || E'\n' || '5. ' || 'suppleant (aal2) : alerte lisible' || ' : ' ||
    CASE WHEN pg_temp.compter('authenticated', suppleant, 'kyc_alertes') NOT IN ('refuse', '0') THEN 'OK' ELSE 'ERREUR' END;

  -- 6. journal non modifiable (meme par la cle de service et le proprietaire).
  BEGIN
    UPDATE public.journal_acces_conformite SET qui = 'modifie' WHERE qui = 'essai';
    res := res || E'\n' || '6. ' || 'journal : modification refusee' || ' : ' || 'ERREUR modification acceptee';
  EXCEPTION WHEN OTHERS THEN
    res := res || E'\n' || '6. ' || 'journal : modification refusee' || ' : ' || 'OK';
  END;
  BEGIN
    DELETE FROM public.journal_acces_conformite WHERE qui = 'essai';
    res := res || E'\n' || '6. ' || 'journal : suppression refusee' || ' : ' || 'ERREUR suppression acceptee';
  EXCEPTION WHEN OTHERS THEN
    res := res || E'\n' || '6. ' || 'journal : suppression refusee' || ' : ' || 'OK';
  END;

  -- 7. envoi vers une autre adresse.
  BEGIN
    INSERT INTO public.envois_documents_client (affaire_id, partie_id, documents, langue, destinataire, resultat, envoye_par)
    VALUES (v_affaire, v_partie, ARRAY['x.pdf'], 'fr', 'client@example.test', 'envoye', 'essai');
    res := res || E'\n' || '7. ' || 'envoi vers une autre adresse que Julien : refuse' || ' : ' || 'ERREUR envoi accepte';
  EXCEPTION WHEN check_violation THEN
    res := res || E'\n' || '7. ' || 'envoi vers une autre adresse que Julien : refuse' || ' : ' || 'OK';
  END;

  -- 8. nom en clair.
  BEGIN
    INSERT INTO public.crm_contacts (type_contact, nom) VALUES ('personne_physique', 'Nom En Clair');
    res := res || E'\n' || '8. ' || 'nom en clair dans un champ personnel : refuse' || ' : ' || 'ERREUR accepte';
  EXCEPTION WHEN check_violation THEN
    res := res || E'\n' || '8. ' || 'nom en clair dans un champ personnel : refuse' || ' : ' || 'OK';
  END;

  -- Fin volontaire : affiche les resultats et annule tout.
  RAISE EXCEPTION 'FIN DU TEST (tout est annule) :%', res;
END $$;
