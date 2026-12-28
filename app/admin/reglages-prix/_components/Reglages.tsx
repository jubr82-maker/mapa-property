"use client";

// Reglages des prix (A6, 27 dec. 2026) : communes par pas de 1 %, ponderations
// et montants par defaut, propositions tirees des derniers avis. Rien n'est
// enregistre avant le bouton « Enregistrer ».
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { formatDecimal, formatPrice } from "@/lib/format/numbers";
import { NomPropre } from "@/components/ui/NomPropre";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { changerReglagesAction, repondrePropositionAction, type Changement, type Reponse } from "../actions";

const nombre = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v.replace(",", "."))) ? null : Number(v.replace(",", ".")));
const sansAccent = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function useEnregistrement() {
  const t = useTranslations("admin_prix");
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const lancer = (f: () => Promise<Reponse>, apres?: () => void) =>
    demarrer(async () => {
      setMessage(null);
      const r = await f().catch(() => ({ ok: false as const, erreur: "enregistrement" }));
      setMessage(r.ok ? { ok: true, texte: t("enregistre", { n: r.n }) } : { ok: false, texte: t(`erreur_${r.erreur}`) });
      if (r.ok) {
        apres?.();
        router.refresh();
      }
    });
  const etat = message ? <p className={message.ok ? "kn-fort" : "kn-bandeau kn-bandeau-alerte"} role="status">{message.texte}</p> : null;
  return { t, enCours, lancer, etat };
}

export type CommuneReglee = { commune: string; ajustement: number; appartement: number | null; maison: number | null };

export function Communes({ communes, disponible }: { communes: CommuneReglee[]; disponible: boolean }) {
  const { t, enCours, lancer, etat } = useEnregistrement();
  const [filtre, setFiltre] = useState("");
  const [motif, setMotif] = useState("");
  const [change, setChange] = useState<Record<string, number>>({});
  const vues = useMemo(() => communes.filter((c) => sansAccent(c.commune).includes(sansAccent(filtre.trim()))), [communes, filtre]);
  const valeur = (c: CommuneReglee) => change[c.commune] ?? c.ajustement;
  const bouger = (c: CommuneReglee, pas: number) => setChange((x) => ({ ...x, [c.commune]: Math.max(-50, Math.min(50, valeur(c) + pas)) }));
  const changes: Changement[] = communes.filter((c) => valeur(c) !== c.ajustement).map((c) => ({ genre: "commune", cle: c.commune, valeur: valeur(c) }));
  const utilise = (prix: number | null, pct: number) => (prix === null ? t("prix_absent") : t("prix_m2", { prix: formatPrice(Math.round(prix * (1 + pct / 100)), "fr") }));
  return (
    <div className="kn-bloc">
      <h2 className="kn-h2">{t("communes_titre")}</h2>
      <p className="kn-note">{t("communes_aide")}</p>
      <div className="kn-champs">
        <label className="kn-champ">{t("chercher_commune")}<input className="kn-saisie" type="search" value={filtre} onChange={(e) => setFiltre(e.target.value)} /></label>
        <label className="kn-champ">{t("motif")}<input className="kn-saisie" value={motif} maxLength={300} onChange={(e) => setMotif(e.target.value)} /></label>
      </div>
      <div className="kn-rang">
        <BoutonFerme ferme={!disponible || !changes.length} cle={disponible ? "prix.sans_changement" : "prix.base"} enCours={enCours}>
          <button type="button" className="kn-btn" disabled={enCours || !disponible || !changes.length} onClick={() => lancer(() => changerReglagesAction(changes, motif), () => { setChange({}); setMotif(""); })}>{t("enregistrer_n", { n: changes.length })}</button>
        </BoutonFerme>
      </div>
      {etat}
      <div className="kn-lignes">
        {vues.map((c) => (
          <div key={c.commune} className="kn-longue">
            <div>
              <p className="kn-fort"><NomPropre texte={c.commune} /></p>
              <p className="kn-note">{t("utilise", { appartement: utilise(c.appartement, valeur(c)), maison: utilise(c.maison, valeur(c)) })}</p>
            </div>
            <div className="kn-valeur">
              <button type="button" className="kn-btn kn-btn-2 kn-rond" aria-label={t("baisser", { commune: c.commune })} onClick={() => bouger(c, -1)}><span aria-hidden="true">−</span></button>
              <output className="kn-fort" style={{ minWidth: 72, textAlign: "center" }}>{valeur(c) > 0 ? "+" : ""}{formatDecimal(valeur(c), "fr")}{"\u00a0"}%</output>
              <button type="button" className="kn-btn kn-btn-2 kn-rond" aria-label={t("monter", { commune: c.commune })} onClick={() => bouger(c, 1)}><span aria-hidden="true">+</span></button>
            </div>
          </div>
        ))}
      </div>
      {!vues.length ? <ListeVide cle="prix.communes" /> : null}
    </div>
  );
}

/** valeur null : jamais enregistree, la case reste vide. */
export type ReglageLigne = { genre: "ponderation" | "montant" | "divers"; cle: string; libelle: string; unite: string; valeur: number | null; pas?: number };
export type GroupeReglages = { titre: string; lignes: ReglageLigne[] };

export function Valeurs({ groupes, disponible, titre, aide }: { groupes: GroupeReglages[]; disponible: boolean; titre: string; aide: string }) {
  const { t, enCours, lancer, etat } = useEnregistrement();
  const [motif, setMotif] = useState("");
  const [change, setChange] = useState<Record<string, string>>({});
  const cle = (l: ReglageLigne) => `${l.genre}:${l.cle}`;
  const changes: Changement[] = groupes.flatMap((g) => g.lignes).flatMap((l) => {
    const v = change[cle(l)] === undefined ? null : nombre(change[cle(l)]);
    return v === null || v === l.valeur ? [] : [{ genre: l.genre, cle: l.cle, valeur: v }];
  });
  return (
    <div className="kn-bloc">
      <h2 className="kn-h2">{titre}</h2>
      <p className="kn-note">{aide}</p>
      <div className="kn-champs">
        <label className="kn-champ">{t("motif")}<input className="kn-saisie" value={motif} maxLength={300} onChange={(e) => setMotif(e.target.value)} /></label>
      </div>
      <div className="kn-rang">
        <BoutonFerme ferme={!disponible || !changes.length} cle={disponible ? "prix.sans_changement" : "prix.base"} enCours={enCours}>
          <button type="button" className="kn-btn" disabled={enCours || !disponible || !changes.length} onClick={() => lancer(() => changerReglagesAction(changes, motif), () => { setChange({}); setMotif(""); })}>{t("enregistrer_n", { n: changes.length })}</button>
        </BoutonFerme>
      </div>
      {etat}
      <div className="kn-deux">
        {groupes.map((g) => (
          <section key={g.titre} className="kn-pile">
            <h3 className="kn-h3">{g.titre}</h3>
            <div className="kn-lignes">
              {g.lignes.map((l) => (
                <label key={cle(l)}>
                  <span>{l.libelle}</span>
                  <span className="kn-valeur">
                    <input className="kn-saisie kn-saisie-court" type="number" inputMode="decimal" step={l.pas ?? (l.unite === "€" ? 100 : 1)} value={change[cle(l)] ?? String(l.valeur ?? "")} onChange={(e) => setChange((x) => ({ ...x, [cle(l)]: e.target.value }))} />
                    <span>{l.unite}</span>
                  </span>
                </label>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

export type PropositionVue = { critere: string; option: string; libelle: string; actuel: number; propose: number; changements: number; sur: number };

export function Propositions({ propositions }: { propositions: PropositionVue[] }) {
  const { t, enCours, lancer, etat } = useEnregistrement();
  if (!propositions.length) return etat;
  return (
    <div className="kn-bloc" data-propositions>
      <h2 className="kn-h2">{t("propositions_titre")}</h2>
      <p className="kn-note">{t("propositions_aide")}</p>
      <div className="kn-lignes">
        {propositions.map((p) => {
          const repondre = (oui: boolean) => lancer(() => repondrePropositionAction(p.critere, p.option, p.propose, oui, t("motif_proposition")));
          return (
            <div key={`${p.critere}.${p.option}`} className="kn-longue">
              <div>
                <p className="kn-fort">{p.libelle}</p>
                <p className="kn-note">{t("proposition_detail", { n: p.changements, sur: p.sur, actuel: formatDecimal(p.actuel, "fr") })}</p>
              </div>
              <div className="kn-valeur">
                <BoutonFerme enCours={enCours}>
                  <span className="kn-rang">
                    <button type="button" className="kn-btn kn-btn-3" disabled={enCours} onClick={() => repondre(true)}>{t("proposition_oui", { pct: formatDecimal(p.propose, "fr") })}</button>
                    <button type="button" className="kn-btn kn-btn-2" disabled={enCours} onClick={() => repondre(false)}>{t("proposition_non")}</button>
                  </span>
                </BoutonFerme>
              </div>
            </div>
          );
        })}
      </div>
      {etat}
    </div>
  );
}
