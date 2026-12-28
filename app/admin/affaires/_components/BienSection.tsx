"use client";

// Documents exacts (11 dec. 2026) : section « Le bien » de la fiche d'une
// affaire, et garde des boutons qui creent un document : si un champ utile
// manque (adresse exacte, compromis, acte, prix, notaire si l'acte est dans
// moins de 60 jours), une fenetre courte montre seulement ces champs ;
// Julien les remplit (ou coche « inconnu pour l'instant »), ils sont
// enregistres dans l'affaire, puis le document est cree.
import { useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Fenetre } from "@/app/admin/_k/Fenetre";
import { TexteEntier } from "@/components/ui/NomPropre";
import type { FicheAffaire } from "@/lib/crm/affaires";
import { BienForm } from "./BienForm";

type Bien = FicheAffaire["bien"];

// Pas de routeur Next ici : la vue est aussi rendue hors de Next (captures).
const EVENEMENT = "mapa-affaire-details-enregistres";

export function BienSection({ affaireId, bien }: { affaireId: string; bien: Bien }) {
  const t = useTranslations("admin_affaires");
  if (!bien.sql55) return <p className="k-note">{t("bien.sql55")}</p>;
  return (
    <>
      {bien.adresseReprise ? <p className="k-note"><TexteEntier texte={t("bien.reprise", { ref: bien.adresseReprise })} /></p> : null}
      <BienForm affaireId={affaireId} type={bien.type} initial={bien.valeurs} listes={bien.listes} onEnregistre={() => window.location.reload()} />
    </>
  );
}

/**
 * Lien ou bouton qui cree un document. Sans champ manquant : suit le lien.
 * Sinon : fenetre des champs manquants, puis le lien.
 */
export function GardeDocument({ affaireId, bien, href, nouvelOnglet = false, className, children }: { affaireId: string; bien: Bien; href: string; nouvelOnglet?: boolean; className: string; children: ReactNode }) {
  const t = useTranslations("admin_affaires");
  const [ouverte, setOuverte] = useState(false);
  const [modifie, setModifie] = useState(false);
  // Champs remplis dans une fenetre : les autres boutons de la page ne la rouvrent pas.
  const [regle, setRegle] = useState(false);
  useEffect(() => {
    const ok = () => setRegle(true);
    window.addEventListener(EVENEMENT, ok);
    return () => window.removeEventListener(EVENEMENT, ok);
  }, []);
  const aller = () => {
    // Nouvel onglet refuse par le navigateur (hors d'un clic) : meme onglet.
    // Avec l'option qui coupe le lien entre les onglets, window.open rend
    // toujours null (audit IA4) : le lien est coupe a la main.
    const onglet = nouvelOnglet ? window.open(href, "_blank") : null;
    if (onglet) {
      onglet.opener = null;
      return;
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- telechargement ou page d'envoi
    window.location.assign(href);
  };
  const manque = bien.sql55 && bien.manquants.length > 0 && !regle;
  return (
    <>
      <a
        href={href}
        className={className}
        target={nouvelOnglet ? "_blank" : undefined}
        rel={nouvelOnglet ? "noopener" : undefined}
        onClick={(e) => {
          if (!manque) return;
          e.preventDefault();
          setOuverte(true);
        }}
      >
        {children}
      </a>
      {manque ? (
        <Fenetre ouverte={ouverte} titre={t("bien.manquants_titre")} modifie={modifie} onFermer={() => { setOuverte(false); setModifie(false); }}>
          <p className="k-sub" style={{ margin: 0 }}><TexteEntier texte={t("bien.manquants_intro")} /></p>
          <BienForm
            affaireId={affaireId}
            type={bien.type}
            initial={bien.valeurs}
            listes={bien.listes}
            seulement={bien.manquants}
            onModifie={setModifie}
            onEnregistre={() => {
              setOuverte(false);
              setModifie(false);
              window.dispatchEvent(new Event(EVENEMENT));
              aller();
            }}
          />
        </Fenetre>
      ) : null}
    </>
  );
}

/** Page d'envoi : champs manquants a remplir avant de preparer les documents. */
export function ManquantsAvantEnvoi({ affaireId, bien }: { affaireId: string; bien: Bien }) {
  const t = useTranslations("admin_affaires");
  return (
    <section className="k-section k-stack" style={{ gap: 14 }}>
      <h2 className="k-h2">{t("bien.manquants_titre")}</h2>
      <p className="k-sub" style={{ margin: 0 }}><TexteEntier texte={t("bien.manquants_intro")} /></p>
      <BienForm affaireId={affaireId} type={bien.type} initial={bien.valeurs} listes={bien.listes} seulement={bien.manquants} onEnregistre={() => window.location.reload()} />
    </section>
  );
}
