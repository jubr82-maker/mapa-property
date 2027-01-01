"use client";

// Lien prive du proprietaire et avis sur le prix (janv. 2027). L'adresse n'est
// montree qu'une fois, juste apres sa creation. Rien n'est envoye.
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { creerLienProprietaireAction, enregistrerAvisPrixAction, revoquerLienProprietaireAction, type RetourProprietaire } from "@/app/admin/properties/[id]/suivi/actions";
import { TexteEntier } from "@/components/ui/NomPropre";
import { formatDateOnly } from "@/lib/datetime";
import type { LienProprietaire as Lien } from "@/lib/proprietaire/gestion";
import { AVIS_PRIX_MAX, DUREES_LIEN, LANGUES_PROPRIETAIRE, type AvisPrix, type LangueProprietaire } from "@/lib/proprietaire/regles";

type T = ReturnType<typeof useTranslations<"admin_2027">>;
const erreurs = (t: T): Record<Exclude<RetourProprietaire, { ok: true }>["erreur"], string> => ({
  session: t("remise_session"), sql95: t("proprio_sql"), ecriture: t("proprio_erreur"), remplacement: t("proprio_erreur_remplacement"), duree: t("proprio_erreur_duree"), langue: t("proprio_erreur_langue"),
  introuvable: t("proprio_erreur_introuvable"), avis_long: t("proprio_erreur_long", { max: AVIS_PRIX_MAX }), avis_coordonnees: t("proprio_erreur_coordonnees"),
});
const nomsLangues = (t: T): Record<LangueProprietaire, string> => ({ fr: t("langue_fr"), en: t("langue_en"), de: t("langue_de") });

/** Un seul geste a la fois ; une panne du reseau est dite, jamais prise pour une reussite. */
function useGeste() {
  const t = useTranslations("admin_2027");
  const router = useRouter();
  const enCours = useRef(false);
  const [message, setMessage] = useState<string | null>(null);
  const lancer = async (geste: () => Promise<RetourProprietaire>, fini: (r: { ok: true; adresse?: string }) => string | null) => {
    if (enCours.current) return;
    enCours.current = true;
    setMessage(null);
    const r = await geste().catch((): RetourProprietaire => ({ ok: false, erreur: "ecriture" }));
    enCours.current = false;
    setMessage(r.ok ? fini(r) : erreurs(t)[r.erreur]);
    if (r.ok) router.refresh();
  };
  return { message, setMessage, lancer };
}
const Message = ({ texte }: { texte: string | null }) => <p role="status">{texte ? <strong><TexteEntier texte={texte} /></strong> : null}</p>;

export function LienProprietaire({ bien, lien, ouvert }: { bien: string; lien: Lien | null; /** Ni expire ni revoque, decide par le serveur. */ ouvert: boolean }) {
  const t = useTranslations("admin_2027");
  const langue = useLocale();
  const id = useId();
  const { message, setMessage, lancer } = useGeste();
  const [adresse, setAdresse] = useState<string | null>(null);

  const creer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void lancer(() => creerLienProprietaireAction(bien, Number(f.get("mois")), String(f.get("langue"))), (r) => {
      setAdresse(r.adresse ?? null);
      return null;
    });
  };
  const copier = () => Promise.resolve().then(() => navigator.clipboard.writeText(adresse ?? "")).then(() => setMessage(t("proprio_copie")), () => setMessage(t("proprio_copie_refusee")));
  const revoquer = (lienId: string) => void lancer(() => revoquerLienProprietaireAction(bien, lienId), () => {
    setAdresse(null);
    return t("proprio_revoque_fait");
  });

  return (
    <div className="a27-formulaire">
      {adresse ? (
        <div role="status" data-lien-neuf>
          <label htmlFor={`${id}-adresse`}>{t("proprio_une_fois")}<textarea id={`${id}-adresse`} readOnly rows={3} className="a27-saisie" value={adresse} onFocus={(e) => e.currentTarget.select()} /></label>
          <p className="a27-actions"><button type="button" className="a27-btn" onClick={() => void copier()}>{t("proprio_copier")}</button></p>
        </div>
      ) : null}
      {lien ? (
        <div data-lien={ouvert ? "ouvert" : "ferme"}>
          <p>{lien.revoque_le ? t("proprio_coupe_le", { date: formatDateOnly(lien.revoque_le, langue) }) : ouvert ? t("proprio_valable", { date: formatDateOnly(lien.expire_le, langue) }) : t("proprio_expire", { date: formatDateOnly(lien.expire_le, langue) })}</p>
          <p className="a27-ligne-info">{lien.derniere_ouverture_le ? t("proprio_ouvert", { date: formatDateOnly(lien.derniere_ouverture_le, langue) }) : t("proprio_jamais_ouvert")}</p>
          {ouvert ? <p className="a27-actions"><button type="button" className="a27-btn a27-btn-doux" onClick={() => revoquer(lien.id)}>{t("proprio_revoquer")}</button></p> : null}
        </div>
      ) : <p className="a27-note">{t("proprio_aucun")}</p>}
      <form className="a27-formulaire" onSubmit={creer}>
        <div className="a27-champs">
          <label htmlFor={`${id}-mois`}>{t("proprio_duree")}<select id={`${id}-mois`} name="mois" defaultValue={3} className="a27-saisie">{DUREES_LIEN.map((n) => <option key={n} value={n}>{t("proprio_mois", { n })}</option>)}</select></label>
          <label htmlFor={`${id}-langue`}>{t("proprio_langue")}<select id={`${id}-langue`} name="langue" defaultValue="fr" className="a27-saisie">{LANGUES_PROPRIETAIRE.map((l) => <option key={l} value={l}>{nomsLangues(t)[l]}</option>)}</select></label>
        </div>
        {ouvert ? <p className="a27-note"><TexteEntier texte={t("proprio_remplace")} /></p> : null}
        <p className="a27-actions"><button type="submit" className="a27-btn">{t("proprio_creer")}</button></p>
      </form>
      <Message texte={message} />
    </div>
  );
}

export function AvisPrixProprietaire({ bien, avis }: { bien: string; avis: AvisPrix }) {
  const t = useTranslations("admin_2027");
  const id = useId();
  const { message, lancer } = useGeste();
  const enregistrer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const texte = (l: LangueProprietaire) => String(f.get(l) ?? "");
    void lancer(() => enregistrerAvisPrixAction(bien, { fr: texte("fr"), en: texte("en"), de: texte("de") }), () => t("proprio_avis_fait"));
  };
  return (
    <form className="a27-formulaire" onSubmit={enregistrer}>
      {LANGUES_PROPRIETAIRE.map((l) => <label key={l} htmlFor={`${id}-${l}`}>{t("proprio_avis_langue", { langue: nomsLangues(t)[l] })}<textarea id={`${id}-${l}`} name={l} rows={l === "fr" ? 5 : 3} maxLength={AVIS_PRIX_MAX} defaultValue={avis[l]} className="a27-saisie" /></label>)}
      <p className="a27-actions"><button type="submit" className="a27-btn">{t("proprio_avis_enregistrer")}</button></p>
      <Message texte={message} />
    </form>
  );
}
