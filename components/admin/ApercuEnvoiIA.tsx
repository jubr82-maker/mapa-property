"use client";

// « Voici exactement ce qui part vers l'IA » (A1 du 26 dec. 2026). Montre le
// texte nettoye tel qu'il partira, avec les mots douteux signales ; un clic
// masque un mot (nouvel apercu calcule par le serveur). Rien ne part sans
// le clic « J'accepte d'envoyer ce texte », donne pour CE texte : l'accord
// est recalcule et verifie cote serveur au moment de l'envoi.
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { Apercu } from "@/lib/ia/apercu";
import type { RaisonSignal } from "@/lib/ia/nettoyage";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";

export type ChargerApercu = (masques: string[]) => Promise<Apercu | { ok: false; raison: string; error?: string }>;

/** Meme regle que masqueValide (lib/ia/nettoyage.ts), sans importer ce module serveur. */
const masqueValideEcran = (m: string) => /^[\p{L}\d][\p{L}\d'’ .-]{0,58}[\p{L}\d]$|^[\p{L}\d]{2}$/u.test(m.trim()) && m.trim() === m;

/** Mot signale qui porte un bouton (les autres n'ont qu'un texte). */
const avecBouton = (s: { raison: RaisonSignal; masque: boolean }) => s.raison === "inconnu" || s.raison === "choisi" || (s.raison !== "nom_frequent" && !s.masque);

const ORDRE: RaisonSignal[] = ["choisi", "formule", "nom_frequent", "mot_aussi_nom", "inconnu"];

export function ApercuEnvoiIA({ charger, onAccepter, onAnnuler, occupe = false }: { charger: ChargerApercu; onAccepter: (masques: string[], empreinte: string) => void; onAnnuler: () => void; occupe?: boolean }) {
  const t = useTranslations("admin_ia_apercu");
  // Cle calculee avec valeur (passage bloque) : les types de next-intl ne la connaissent pas.
  const tv = t as unknown as (cle: string, valeurs: Record<string, string>) => string;
  const [masques, setMasques] = useState<string[]>([]);
  const [etat, setEtat] = useState<{ charge: boolean; apercu: Awaited<ReturnType<ChargerApercu>> | null }>({ charge: true, apercu: null });

  const recharger = useCallback(async (m: string[]) => {
    setEtat((e) => ({ ...e, charge: true }));
    try {
      setEtat({ charge: false, apercu: await charger(m) });
    } catch {
      setEtat({ charge: false, apercu: { ok: false, raison: "reseau" } });
    }
  }, [charger]);

  useEffect(() => {
    // Premier apercu, sans mot masque.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void recharger([]);
  }, [recharger]);

  const changer = (mot: string, masquer: boolean) => {
    const m = masquer ? [...new Set([...masques, mot])] : masques.filter((x) => x !== mot);
    setMasques(m);
    void recharger(m);
  };
  // Serie 5 : mot « inconnu », masque par defaut. « C'est un mot normal »
  // l'ajoute sous la forme "=mot" (lib/ia/nettoyage.ts, PREFIXE_NORMAL) ;
  // le serveur recalcule l'apercu, qui reste exactement le texte qui part.
  const normal = (mot: string, oui: boolean) => changer(`=${mot}`, oui);

  const a = etat.apercu;
  const signales = a?.ok ? [...a.signales].sort((x, y) => ORDRE.indexOf(x.raison) - ORDRE.indexOf(y.raison)) : [];
  const bouton = "inline-flex min-h-11 items-center justify-center rounded-full px-5 font-mono text-[11px] uppercase tracking-[0.18em] disabled:opacity-50";

  return (
    <section className="mt-3 rounded-xl border border-ink/20 bg-bg px-4 py-4 text-ink" data-apercu-ia aria-live="polite">
      <h3 className="font-display text-lg font-bold">{t("titre")}</h3>
      <p className="mt-1 text-sm text-ink-mid">{t("intro")}</p>
      {etat.charge && <p className="mt-3 text-sm text-ink-mid">{t("calcul")}</p>}
      {!etat.charge && a && !a.ok && (
        <div role="alert" className="mt-3 text-sm text-red-700" data-apercu-refus>
          <p>
            {"error" in a && a.error ? a.error : t.has(`refus_${a.raison}` as never) ? t(`refus_${a.raison}` as never) : t("refus_autre")}
          </p>
          {"blocage" in a && a.blocage && <p className="mt-1 break-words font-medium" data-apercu-passage>{tv("passage_en_cause", { passage: a.blocage.passage })}</p>}
          {/* Serie 4 : le mot en cause peut etre masque d'ici (il ne part pas,
              il revient au retour) ; sinon, corriger le texte de la fiche. */}
          {"blocage" in a && a.blocage && a.blocage.barriere !== "donnee" && masqueValideEcran(a.blocage.mot) && (
            <BoutonFerme enCours={occupe || etat.charge}>
              <button type="button" disabled={occupe || etat.charge} onClick={() => changer(a.blocage!.mot, true)} className="mt-2 min-h-11 text-xs text-gold-deep underline underline-offset-4" data-apercu-masquer-blocage>
                {tv("masquer_blocage", { mot: a.blocage.mot })}
              </button>
            </BoutonFerme>
          )}
        </div>
      )}
      {!etat.charge && a?.ok && (
        <>
          <div className="mt-3 space-y-3">
            {a.champs.map((c) => (
              <div key={c.nom}>
                <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-ink-soft">{t.has(`champ_${c.nom}` as never) ? t(`champ_${c.nom}` as never) : c.nom}</p>
                <pre className="mt-1 max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-bg-soft px-3 py-2 font-sans text-sm" data-apercu-texte>{c.texte}</pre>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-soft">{t("reperes")}</p>
          <h4 className="mt-4 text-sm font-semibold">{signales.length ? t("signales_titre", { n: signales.length }) : t("signales_aucun")}</h4>
          {signales.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2" data-apercu-signales>
              {signales.map((s) => (
                <li key={`${s.raison}|${s.mot}`} className="flex max-w-full flex-wrap items-center gap-2 rounded-full border border-ink/20 px-3 py-1 text-sm">
                  <span className="break-all font-medium">{s.mot}</span>
                  <span className="text-xs text-ink-mid">{t(`raison_${s.raison}`)}</span>
                  <BoutonFerme ferme={s.raison === "inconnu" && s.masque && !masqueValideEcran(s.mot)} cle="ia.mot_garde" enCours={(occupe || etat.charge) && avecBouton(s)}>
                    {s.raison === "inconnu" ? (
                      s.masque ? (
                        <button type="button" disabled={occupe || etat.charge || !masqueValideEcran(s.mot)} onClick={() => normal(s.mot, true)} className="min-h-11 text-xs text-gold-deep underline underline-offset-4" data-apercu-mot-normal>{t("mot_normal")}</button>
                      ) : (
                        <button type="button" disabled={occupe || etat.charge} onClick={() => normal(s.mot, false)} className="min-h-11 text-xs text-gold-deep underline underline-offset-4" data-apercu-remasquer>{t("remasquer")}</button>
                      )
                    ) : s.raison === "choisi" ? (
                      <button type="button" disabled={occupe || etat.charge} onClick={() => changer(s.mot, false)} className="min-h-11 text-xs text-gold-deep underline underline-offset-4">{t("demasquer")}</button>
                    ) : s.raison === "nom_frequent" ? (
                      // Serie 6 : nom de la liste des noms connus, toujours masque, sans bouton.
                      <span className="text-xs text-ink-mid" data-apercu-nom-connu>{t("nom_frequent_aide")}</span>
                    ) : !s.masque ? (
                      <button type="button" disabled={occupe || etat.charge} onClick={() => changer(s.mot, true)} className="min-h-11 text-xs text-gold-deep underline underline-offset-4">{t("masquer")}</button>
                    ) : (
                      <span className="text-xs text-ink-mid">{t("deja_masque")}</span>
                    )}
                  </BoutonFerme>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <BoutonFerme ferme={!a?.ok} cle="ia.apercu_absent" enCours={occupe || etat.charge}>
          <button type="button" disabled={occupe || etat.charge || !a?.ok} onClick={() => a?.ok && onAccepter(masques, a.empreinte)} className={`${bouton} bg-ink text-bg hover:bg-gold-deep`} data-apercu-accepter>
            {t("accepter")}
          </button>
        </BoutonFerme>
        <BoutonFerme enCours={occupe}>
          <button type="button" disabled={occupe} onClick={onAnnuler} className={`${bouton} border border-ink/30 text-ink`}>
            {t("annuler")}
          </button>
        </BoutonFerme>
      </div>
      <p className="mt-2 text-xs text-ink-soft">{t("accord_aide")}</p>
    </section>
  );
}
