"use client";

// Effacer les donnees d'une personne (audit du 28 dec. 2026, A36). Deux
// etapes : la liste de ce que le site a sur elle (nombres, jamais un nom),
// puis l'effacement confirme de cette liste exacte. Une liste qui a change
// est refusee par le serveur ; changer la saisie oublie la liste.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { TexteEntier } from "@/components/ui/NomPropre";
import { dateCourte } from "@/lib/crm/contacts-outils";
import type { Decision, ListePersonne } from "@/lib/crm/effacement";
import { effacerPersonneAction, listerPersonneAction } from "../actions";
import { erreur } from "./format";

const GROUPES: Decision[] = ["effacable", "a_garder", "a_verifier"];

export function EffacerPersonne({ initial }: { initial: string }) {
  const t = useTranslations("admin_effacement");
  const router = useRouter();
  const [saisie, setSaisie] = useState(initial);
  const [liste, setListe] = useState<ListePersonne | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  // Demandes de moins de 3 ans : montrees, et confirmees par une case en plus.
  const [recentesVues, setRecentesVues] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();

  const oublier = () => {
    setListe(null);
    setConfirmer(false);
    setRecentesVues(false);
  };
  const chercher = () =>
    demarrer(async () => {
      setMessage(null);
      oublier();
      const r = await listerPersonneAction(saisie).catch(() => ({ ok: false as const, erreur: "inconnue" }));
      if (r.ok) setListe(r.liste);
      else setMessage({ ok: false, texte: erreur(t, r.erreur) });
    });
  const effacer = () =>
    demarrer(async () => {
      if (!liste) return;
      const r = await effacerPersonneAction(saisie, liste.signature, recentesVues).catch(() => ({ ok: false as const, erreur: "inconnue" }));
      oublier();
      setMessage(r.ok ? { ok: true, texte: t("fait", { effacees: r.effacees, gardees: r.gardees }) } : { ok: false, texte: erreur(t, r.erreur) });
      if (r.ok) router.refresh();
    });

  const nomTable = (table: string) => (t.has(`tables.${table}`) ? t(`tables.${table}`) : table);
  /** Une ligne par table (et par raison), avec le nombre. */
  const lignes = (d: Decision) => {
    const n = new Map<string, number>();
    for (const l of liste?.lignes ?? []) if (l.decision === d) n.set(`${l.table}|${l.raison}`, (n.get(`${l.table}|${l.raison}`) ?? 0) + l.nombre);
    return [...n].map(([cle, nombre]) => {
      const [table, raison] = cle.split("|");
      const texte = t("ligne", { table: nomTable(table), n: nombre });
      return <li key={cle}>{d === "a_garder" && t.has(`raisons.${raison}`) ? `${texte} (${t(`raisons.${raison}`)})` : texte}</li>;
    });
  };
  const effacables = liste?.lignes.some((l) => l.decision === "effacable") ?? false;

  return (
    <details>
      <summary style={{ cursor: "pointer", fontWeight: 600, minHeight: 44, alignContent: "center" }}>{t("titre")}</summary>
      <div className="space-y-3" style={{ marginTop: 8 }}>
        <p>{t("aide")}</p>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            chercher();
          }}
        >
          <label className="block">
            <span className="block"><TexteEntier texte={t("champ")} /></span>
            <input
              type="text"
              value={saisie}
              maxLength={254}
              required
              autoComplete="off"
              className="k-input"
              onChange={(e) => {
                setSaisie(e.target.value);
                oublier();
              }}
            />
          </label>
          <BoutonFerme enCours={enCours}>
            <button type="submit" className="k-btn k-btn-ghost" disabled={enCours}>{enCours && !liste ? t("recherche_en_cours") : t("chercher")}</button>
          </BoutonFerme>
        </form>
        {liste ? (
          <div className="space-y-3">
            {liste.lignes.length ? null : <p><TexteEntier texte={t("rien")} /></p>}
            {GROUPES.map((d) => {
              const l = lignes(d);
              return l.length ? (
                <div key={d}>
                  <p style={{ fontWeight: 600 }}>{t(d)}</p>
                  <ul className="list-disc pl-5">{l}</ul>
                </div>
              ) : null;
            })}
            {liste.recentes.length ? (
              <div role="alert" className="k-band k-band-orange">
                <p style={{ fontWeight: 600 }}>{t("recentes_titre")}</p>
                <ul className="list-disc pl-5">
                  {liste.recentes.map((x, i) => <li key={i}>{x.le ? t("recente_le", { table: nomTable(x.table), date: dateCourte(x.le) }) : t("recente_sans_date", { table: nomTable(x.table) })}</li>)}
                </ul>
              </div>
            ) : null}
            <div>
              <p style={{ fontWeight: 600 }}><TexteEntier texte={t("ailleurs_titre")} /></p>
              <ul className="list-disc pl-5">{liste.hors_du_site.map((x) => <li key={x}>{t(`ailleurs.${x}`)}</li>)}</ul>
              <p><TexteEntier texte={t("a_la_main")} /></p>
            </div>
            {!effacables ? null : confirmer ? (
              <div className="space-y-3">
                <p role="alert">{t("confirmer_aide")}</p>
                {liste.recentes.length ? (
                  <label className="flex items-start gap-3" style={{ minHeight: 44 }}>
                    <input type="checkbox" checked={recentesVues} onChange={(e) => setRecentesVues(e.target.checked)} style={{ marginTop: 4 }} />
                    <span>{t("recentes_confirmer")}</span>
                  </label>
                ) : null}
                <div className="flex flex-wrap gap-3">
                  <BoutonFerme enCours={enCours}>
                    <button type="button" className="k-btn k-btn-alerte" disabled={enCours || (liste.recentes.length > 0 && !recentesVues)} onClick={effacer}>{enCours ? t("en_cours") : t("confirmer")}</button>
                  </BoutonFerme>
                  <button type="button" className="k-btn k-btn-ghost" onClick={() => setConfirmer(false)}>{t("annuler")}</button>
                </div>
              </div>
            ) : (
              <button type="button" className="k-btn k-btn-ghost" onClick={() => setConfirmer(true)}>{t("effacer")}</button>
            )}
          </div>
        ) : null}
        {message ? <p role={message.ok ? "status" : "alert"} className={message.ok ? "k-success" : "k-error"}>{message.texte}</p> : null}
      </div>
    </details>
  );
}
