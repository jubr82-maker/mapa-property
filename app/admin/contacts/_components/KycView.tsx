"use client";

// Fiche client KYC en 4 etapes (15 dec. 2026) : ecran d'une etape. Tout le
// contenu vient du moteur (lib/crm/kyc4.ts) : sections A, B, C..., lignes,
// pastilles et actions. Les boutons appellent les actions existantes
// (kycAction) ou menent a l'endroit exact (champ, partie du dossier).
// Recherches (presse, personnes exposees) construites DANS LE NAVIGATEUR
// au clic : le nom ne passe ni par le serveur ni par une IA.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { lienPresse, lienRecherchePpe, mailtoSanctions, LIEN_GOAML } from "@/lib/crm/controles-regles";
import { PERSONNES_MAPA } from "@/lib/crm/fiche";
import { ETAPES_KYC, lienEtape, MOTIFS_REFUS, type ActionKyc, type CodeActionKyc, type DetailKyc, type EtapeKyc, type LigneKyc, type MotifRefus } from "@/lib/crm/kyc4-listes";
import type { VueKyc } from "@/lib/crm/kyc4-serveur";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { TexteEntier } from "@/components/ui/NomPropre";
import { ActionSigner } from "@/app/admin/conformite/_components/ActionSigner";
import { kycAction } from "../[ref]/kyc/actions";

const VALIDATEURS = ["responsable", "suppleant"] as const;
const dateFr = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");

export function KycView({ vue, etape, gerant }: { vue: VueKyc; etape: EtapeKyc; gerant: string | null }) {
  const t = useTranslations("admin_kyc");
  const tcc = useTranslations("admin_contact_complet");
  const tl = useTranslations("admin_listes");
  const locale = useLocale();
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [panneau, setPanneau] = useState<"accepter" | "refuser" | null>(null);
  const [par, setPar] = useState("");
  const [validateur, setValidateur] = useState("");
  const [motif, setMotif] = useState<MotifRefus | "">("");

  const index = ETAPES_KYC.indexOf(etape);
  const vueEtape = vue.fiche.etapes[index];
  const suivante = ETAPES_KYC[index + 1] ?? null;

  const erreurTexte = (code: string) => {
    const c = code.startsWith("dossier_") ? code.slice(8) : code;
    return t.has(`erreurs.${c}`) ? t(`erreurs.${c}`) : t("erreurs.inconnue");
  };

  const lancer = (code: CodeActionKyc, extra: { par?: string; validateur?: string; motif?: string } = {}) => {
    if (enCours) return;
    setMessage(null);
    demarrer(async () => {
      // Session expiree ou coupure : un message, jamais la page d'erreur.
      const r = await kycAction({ reference: vue.reference, code, ...extra }).catch(() => ({ ok: false as const, erreur: "inconnue" }));
      if (r.ok) {
        setPanneau(null);
        setMessage({ ok: true, texte: t(`reussi.${code}`) });
        router.refresh();
      } else setMessage({ ok: false, texte: erreurTexte(r.erreur) });
    });
  };

  const valeurDe = (d: DetailKyc): string => {
    const v = d.valeur ?? "";
    if (!v) return "";
    switch (d.code) {
      case "mode":
      case "mode_signal":
        return tcc(`listes.modes_paiement.${v}`);
      case "origine":
        return tcc(`listes.origines_fonds.${v}`);
      case "objet":
        return tl(`objets_operation.${v}`);
      case "refuse":
        return t(`motifs.${v}`);
      case "recue_type":
      case "manque_type":
        return tl(`types_piece.${v}`);
      case "envoye":
      case "a_envoyer":
        return v.split("+").map((r) => tl(`roles.${r}`)).join(", ");
      default:
        return d.code.startsWith("niveau_") ? tl(`niveaux_risque.${v}`) : ["non", "non_preuve", "oui_preuve", "oui_vigilance", "oui_vigilance_faite"].includes(d.code) ? t(`sources_ppe.${v}`) : v;
    }
  };

  const detailTexte = (l: LigneKyc): string | null => {
    const d = l.detail;
    if (!d) return null;
    const cle = `details.${d.code}`;
    if (!t.has(cle)) return null;
    return t(cle, { date: dateFr(d.date), n: d.n ?? 0, ref: d.ref ?? l.ref ?? "", valeur: valeurDe(d) });
  };

  const bouton = (a: ActionKyc, i: number) => {
    const libelle = t(`actions.${a.cle}`);
    switch (a.genre) {
      case "lien":
        return <Link key={i} href={a.href} className={`kq-btn kq-b-${a.style}`}>{libelle}</Link>;
      case "externe":
        return a.href.startsWith("mailto:")
          ? <a key={i} href={a.href} className="kq-btn kq-b-externe">{libelle}</a>
          : <a key={i} href={a.href} target="_blank" rel="noopener noreferrer" className="kq-btn kq-b-externe">{libelle}</a>;
      case "recherche":
        return (
          <button
            key={i}
            type="button"
            className="kq-btn kq-b-externe"
            onClick={() => {
              const lien = a.quoi === "ppe" ? lienRecherchePpe(vue.recherche.prenom, vue.recherche.nom) : lienPresse(vue.recherche.prenom, vue.recherche.nom, locale === "en" || locale === "de" ? locale : "fr");
              window.open(lien, "_blank", "noopener,noreferrer");
            }}
          >
            {libelle}
          </button>
        );
      case "signer":
        return <ActionSigner key={i} document={a.document} libelle={libelle} signataire={gerant ?? t("gerant_inconnu")} aujourdhui={vue.aujourdhui} />;
      case "action":
        if (a.code === "accepter" || a.code === "refuser") {
          return (
            <button key={i} type="button" className={`kq-btn kq-b-${a.style}`} aria-expanded={panneau === a.code} onClick={() => setPanneau(panneau === a.code ? null : a.code === "accepter" ? "accepter" : "refuser")}>
              {libelle}
            </button>
          );
        }
        return (
          <BoutonFerme key={i} enCours={enCours}>
            <button type="button" className={`kq-btn kq-b-${a.style}`} disabled={enCours} onClick={() => lancer(a.code)}>
              {libelle}
            </button>
          </BoutonFerme>
        );
    }
  };

  const choixValidateur = vue.dossier ? (
    <label className="kq-champ">
      <span>{t("decision.validateur")}</span>
      <select value={validateur} onChange={(e) => setValidateur(e.target.value)}>
        <option value="">{t("decision.choisir")}</option>
        {VALIDATEURS.map((v) => <option key={v} value={v}>{tl(`validateurs.${v}`)}</option>)}
      </select>
    </label>
  ) : null;

  const panneauDecision = panneau === "accepter" ? (
    <div className="kq-panneau">
      <label className="kq-champ">
        <span>{t("decision.par")}</span>
        <select value={par} onChange={(e) => setPar(e.target.value)}>
          <option value="">{t("decision.choisir")}</option>
          {PERSONNES_MAPA.map((p) => <option key={p} value={p}>{tcc(`listes.personnes.${p}`)}</option>)}
        </select>
      </label>
      {choixValidateur}
      <p className="kq-consigne"><TexteEntier texte={t("decision.consigne_accepter")} /></p>
      <div className="kq-actions">
        <BoutonFerme ferme={!par || (!!vue.dossier && !validateur)} enCours={enCours} cle={!par ? "conformite.fiche_personne" : "conformite.fiche_validateur"}>
          <button type="button" className="kq-btn kq-b-ok" disabled={enCours || !par || (!!vue.dossier && !validateur)} onClick={() => lancer("accepter", { par, validateur })}>{t("actions.confirmer_accepter")}</button>
        </BoutonFerme>
      </div>
    </div>
  ) : panneau === "refuser" ? (
    <div className="kq-panneau">
      <label className="kq-champ">
        <span>{t("decision.motif")}</span>
        <select value={motif} onChange={(e) => setMotif(e.target.value as MotifRefus | "")}>
          <option value="">{t("decision.choisir")}</option>
          {MOTIFS_REFUS.map((m) => <option key={m} value={m}>{t(`motifs.${m}`)}</option>)}
        </select>
      </label>
      {choixValidateur}
      {motif ? <p className="kq-consigne">{t(`consignes.${motif}`)}</p> : null}
      {motif === "sanctions_confirmee" ? (
        <div className="kq-actions"><a className="kq-btn kq-b-externe" href={mailtoSanctions(vue.reference)}>{t("actions.ecrire_ministere")}</a></div>
      ) : motif === "soupcon" ? (
        <div className="kq-actions">
          <Link className="kq-btn kq-b-probleme" href={vue.dossier ? `/admin/conformite/alertes/nouvelle?dossier=${vue.dossier}` : vue.affaire ? `/admin/conformite/alertes/nouvelle?affaire=${vue.affaire}` : "/admin/conformite/alertes/nouvelle"}>{t("actions.alerte_interne")}</Link>
          <a className="kq-btn kq-b-externe" href={LIEN_GOAML} target="_blank" rel="noopener noreferrer">{t("actions.goaml")}</a>
        </div>
      ) : null}
      <div className="kq-actions">
        <BoutonFerme ferme={!motif || (!!vue.dossier && !validateur)} enCours={enCours} cle={!motif ? "conformite.fiche_motif" : "conformite.fiche_validateur"}>
          <button type="button" className="kq-btn kq-b-probleme" disabled={enCours || !motif || (!!vue.dossier && !validateur)} onClick={() => lancer("refuser", { motif, validateur })}>{t("actions.confirmer_refuser")}</button>
        </BoutonFerme>
      </div>
    </div>
  ) : null;

  const roles = vue.roles.map((r) => (tl.has(`roles_contact.${r}`) ? tl(`roles_contact.${r}`) : r)).join(", ") || t("entete.sans_role");
  const info = [vue.reference, roles, t(vue.societe ? "entete.morale" : "entete.physique"), vue.affaire ? t("entete.affaire", { ref: vue.affaire }) : t("entete.sans_affaire")].join(" · ");

  return (
    <div className="kq-page">
      <Link href="/admin/contacts" className="kq-retour">{t("entete.retour")}</Link>
      <h1 className="kq-nom">{vue.nom}</h1>
      <p className="kq-ligne-info">{info}</p>
      <p className="kq-avancement">{t("entete.avancement", { x: index + 1, n: vueEtape.aFaire })}</p>

      <nav aria-label={t("entete.etapes")}>
        <ol className="kq-onglets">
          {vue.fiche.etapes.map((e, i) => (
            <li key={e.etape}>
              <Link href={lienEtape(vue.reference, e.etape)} className="kq-onglet" aria-current={e.etape === etape ? "page" : undefined}>
                <span className="kq-onglet-titre">{t("onglet", { x: i + 1, titre: t(`etapes.${e.etape}`) })}</span>
                <span>{e.aFaire ? t("entete.points", { n: e.aFaire }) : t("entete.termine")}</span>
                <span className="kq-onglet-barre" aria-hidden="true"><span style={{ width: `${e.total ? Math.round((e.faits / e.total) * 100) : 100}%` }} /></span>
              </Link>
            </li>
          ))}
        </ol>
      </nav>

      {etape === "controles" ? (
        <div className="kq-actions">
          <BoutonFerme enCours={enCours}>
            <button type="button" className="kq-btn kq-b-principal" disabled={enCours} onClick={() => lancer("lancer_controles")}>{t("actions.lancer")}</button>
          </BoutonFerme>
        </div>
      ) : null}
      {message ? (
        <p className={`kq-message${message.ok ? "" : " kq-message-erreur"}`} role="status">
          {message.texte}
          {message.ok ? null : <ErreurExpliquee cle="conformite.fiche" suite />}
        </p>
      ) : null}

      {/* Une seule fois par ecran : ce que veulent dire les pastilles presentes. */}
      <p className="kq-actions">
        {[...new Set(vueEtape.sections.flatMap((s) => s.lignes.map((l) => l.etat)))].map((e) => (
          <StatutExplique key={e} statut={`conf_fiche.${e}`} compact>
            <span className={`kq-pastille kq-p-${e}`}>{t(`etats.${e}`)}</span>
          </StatutExplique>
        ))}
      </p>

      {vueEtape.sections.map((s) => (
        <section key={s.cle} className="kq-section" aria-labelledby={`kq-${s.cle}`} id={`section-${s.cle}`}>
          <div className="kq-section-tete">
            <h2 className="kq-section-titre" id={`kq-${s.cle}`}>{t("section", { lettre: s.lettre, titre: t(`sections.${etape}.${s.cle}`) })}</h2>
            <span className="kq-compteur">{s.total ? t("compteur", { faits: s.faits, total: s.total }) : t("compteur_sans_objet")}</span>
          </div>
          {s.lignes.map((l, i) => {
            const detail = detailTexte(l);
            const decision = l.actions.some((a) => a.genre === "action" && (a.code === "accepter" || a.code === "refuser"));
            return (
              <div key={`${l.cle}-${l.ref ?? i}`} className="kq-rang">
                <div>
                  <div className="kq-libelle">{t(`lignes.${l.cle}`)}{l.ref ? ` ${l.ref}` : ""}</div>
                  {detail ? <p className="kq-detail">{detail}</p> : null}
                </div>
                <span className={`kq-pastille kq-p-${l.etat}`}>{t(`etats.${l.etat}`)}</span>
                {l.actions.length ? <div className="kq-actions">{l.actions.map(bouton)}</div> : null}
                {decision ? panneauDecision : null}
              </div>
            );
          })}
        </section>
      ))}

      <div className="kq-suite">
        {suivante ? (
          <Link href={lienEtape(vue.reference, suivante)} className="kq-btn kq-b-principal">{t("suivante", { titre: t(`etapes.${suivante}`) })}</Link>
        ) : (
          <Link href={`/admin/contacts/${vue.reference}`} className="kq-btn kq-b-principal">{t("actions.ouvrir_fiche")}</Link>
        )}
        <Link href="/admin/contacts" className="kq-btn kq-b-secondaire">{t("entete.retour")}</Link>
      </div>
    </div>
  );
}
