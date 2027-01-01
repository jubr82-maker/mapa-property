"use client";

// Liste des contacts du nouvel admin (janv. 2027) : etiquettes, filtres, tri
// et apercu sans ouvrir la fiche. Les donnees viennent de la page, apres sa
// garde ; rien n'est enregistre ni envoye ici. Ecran large : l'apercu est a
// droite et suit la souris ou le clavier. Telephone : il s'ouvre sous la ligne.
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { lib } from "@/app/admin/contacts/_components/format";
import { TexteEntier } from "@/components/ui/NomPropre";
import { ADRESSE_LISTE_CONTACTS } from "@/lib/admin2027/menu";
import type { DerniereAction, RdvAVenir } from "@/lib/crm/apercus-contacts";
import { adresseContacts, ETIQUETTES, TRIS_CONTACT, type Etiquette, type FiltresContacts, type ListeFiltree } from "@/lib/crm/liste-2027";
import { ETAPES_LISTE, type EtapeListe } from "@/lib/crm/liste-filtres";
import { formatDateTime } from "@/lib/datetime";
import { formatPrice } from "@/lib/format/numbers";
import { AideBloc } from "./AideBloc";
import { nomsTypes } from "./noms-rdv";

export type ContactVu = {
  reference: string; nom: string | null; langue: string; etiquettes: Etiquette[]; /** Projet lu dans ses demandes, pas note sur la fiche. */ deduit: boolean;
  types: string[]; communes: string[]; chambres: number | null; budgetMin: number | null; budgetMax: number | null; vend: { types: string[]; commune: string | null; prix: number | null };
  etape: EtapeListe; demande: { le: string | null; origine: string | null; bien: string | null } | null; compatibles: number;
  prochaine: { texte: string; le: string | null; retard: boolean } | null; derniere: DerniereAction | "panne" | null; rdv: RdvAVenir[] | "panne" | "absent";
  telephone: string | null; email: string | null;
};
export type ContactsProps = { /** null : lecture impossible. */ contacts: ContactVu[] | null; total: number; nombres: ListeFiltree["nombres"]; communes: string[]; filtres: FiltresContacts; n: number; doublons: number; aide?: ReactNode };
type T = ReturnType<typeof useTranslations<"admin_2027">>;

const nomsEtiquettes = (t: T): Record<Etiquette, string> => ({ achat: t("contact_achat"), location: t("contact_location"), vente: t("contact_vente"), bailleur: t("contact_bailleur") });
const nomsEtapes = (t: T): Record<EtapeListe, string> => ({ nouveau: t("contact_etape_nouveau"), en_cours: t("contact_etape_en_cours"), visite: t("contact_etape_visite"), offre: t("contact_etape_offre"), cloture: t("contact_etape_cloture") });
function budgetDe(t: T, c: ContactVu, langue: string): string | null {
  const [min, max] = [c.budgetMin, c.budgetMax].map((x) => (x === null ? null : formatPrice(x, langue)));
  return min && max ? t("contact_budget_entre", { min, max }) : max ? t("contact_budget_max", { max }) : min ? t("contact_budget_min", { min }) : null;
}

export function Contacts({ contacts, total, nombres, communes, filtres: f, n, doublons, aide }: ContactsProps) {
  const t = useTranslations("admin_2027");
  const etiquettes = nomsEtiquettes(t);
  const etapes = nomsEtapes(t);
  const tris = { recent: t("contacts_tri_recent"), nom: t("contacts_tri_nom"), projet: t("contacts_tri_projet"), action: t("contacts_tri_action") };
  return (
    <div className="a27-page" data-a27-page>
      <header className="a27-entete">
        <h1 className="a27-titre">{t("contacts_titre")}</h1>
        <p className="a27-actions">
          <Link href="/admin/contacts/nouveau" className="a27-btn">{t("action_contact")}</Link>
          <Link href={ADRESSE_LISTE_CONTACTS} className="a27-btn a27-btn-doux"><TexteEntier texte={t("contacts_gestion")} /></Link>
          {doublons > 0 ? <Link href="/admin/contacts/doublons" className="a27-btn a27-btn-doux">{t("contacts_doublons", { n: doublons })}</Link> : null}
        </p>
      </header>
      {!contacts ? <p className="a27-vide" role="status" data-contacts="lecture"><TexteEntier texte={t("contacts_panne")} /></p> : (
        <section className="a27-zone" data-contacts="ok">
          <div className="a27-zone-nom"><h2 className="a27-h2">{t("contacts_nombre", { n: total })}</h2><AideBloc nom={t("contacts_titre")} texte={t("aide_contacts")} /></div>
          <nav className="a27-actions" aria-label={t("contacts_projets")}>
            {([null, ...ETIQUETTES] as const).map((e) => (
              <Link key={e ?? "tous"} href={adresseContacts(f, { projet: e })} scroll={false} className={f.projet === e ? "a27-btn" : "a27-btn a27-btn-doux"} aria-current={f.projet === e ? "page" : undefined}>{t("contacts_choix", { nom: e ? etiquettes[e] : t("contacts_tous"), n: nombres[e ?? "tous"] })}</Link>
            ))}
          </nav>
          {/* key : « Tout remettre a zero » change l'adresse sans recharger, les champs suivent. */}
          <form key={adresseContacts(f)} action="/admin/contacts" className="a27-formulaire" role="search">
            {f.projet ? <input type="hidden" name="projet" value={f.projet} /> : null}
            <div className="a27-champs">
              <label><span><TexteEntier texte={t("contacts_chercher")} /></span><input type="search" name="q" maxLength={120} defaultValue={f.q} className="a27-saisie" /></label>
              <label>{t("contacts_commune")}<select name="commune" defaultValue={f.commune ?? ""} className="a27-saisie"><option value="">{t("contacts_toutes")}</option>{communes.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
              <label>{t("contact_etape")}<select name="etape" defaultValue={f.etape ?? ""} className="a27-saisie"><option value="">{t("contacts_toutes")}</option>{ETAPES_LISTE.map((e) => <option key={e} value={e}>{etapes[e]}</option>)}</select></label>
              <label>{t("biens_tri")}<select name="tri" defaultValue={f.tri} className="a27-saisie">{TRIS_CONTACT.map((x) => <option key={x} value={x}>{tris[x]}</option>)}</select></label>
            </div>
            <p className="a27-actions"><button type="submit" className="a27-btn">{t("biens_appliquer")}</button><Link href="/admin/contacts" className="a27-btn a27-btn-doux">{t("biens_effacer")}</Link></p>
          </form>
          {contacts.length ? <ListeEtApercu key={adresseContacts(f)} contacts={contacts} /> : <p className="a27-vide">{nombres.tous || f.q || f.etape || f.commune ? t("contacts_vide_filtre") : t("contacts_vide")}</p>}
          {total > contacts.length ? <p className="a27-actions"><Link href={adresseContacts(f, { n: n + 100 })} scroll={false} className="a27-btn a27-btn-doux">{t("contacts_plus", { reste: total - contacts.length })}</Link></p> : null}
        </section>
      )}
      {aide}
    </div>
  );
}

function ListeEtApercu({ contacts }: { contacts: ContactVu[] }) {
  const t = useTranslations("admin_2027");
  const tl = useTranslations("admin_listes");
  const langue = useLocale();
  const etiquettes = nomsEtiquettes(t);
  // `garde` : ouvert par un appui, il reste ; sinon il suit la souris ou le clavier.
  const [vu, setVu] = useState({ reference: contacts[0].reference, garde: false });
  const attente = useRef<ReturnType<typeof setTimeout> | null>(null);
  const annuler = () => {
    if (attente.current) clearTimeout(attente.current);
  };
  useEffect(() => annuler, []);
  const suivre = (reference: string) => setVu((v) => (v.garde ? v : { reference, garde: false }));
  const choisi = contacts.find((c) => c.reference === vu.reference) ?? contacts[0];
  const resume = (c: ContactVu) => {
    const vend = c.etiquettes[0] === "vente" || (c.etiquettes[0] === "bailleur" && !c.types.length && !c.communes.length);
    return [...(vend ? c.vend.types : c.types).map((x) => lib(tl,"types_bien_recherche", x)), ...(vend ? [c.vend.commune] : c.communes), vend ? (c.vend.prix ? formatPrice(c.vend.prix, langue) : null) : budgetDe(t, c, langue)].filter(Boolean).join(", ");
  };
  return (
    <div className="a27-contacts">
      <ul className="a27-liste">
        {contacts.map((c) => {
          const ouvert = vu.garde && vu.reference === c.reference;
          const r = resume(c);
          return (
            <li key={c.reference} className="a27-contact" data-contact={c.reference} data-vu={choisi.reference === c.reference || undefined}
              onPointerEnter={(e) => { if (e.pointerType === "mouse") { annuler(); attente.current = setTimeout(() => suivre(c.reference), 140); } }} onPointerLeave={annuler} onFocus={() => suivre(c.reference)}>
              <div className="a27-contact-tete">
                <div className="a27-bien-corps">
                  <p className="a27-bien-etats">
                    {c.etiquettes.length ? c.etiquettes.map((e) => <span key={e} className="a27-etiquette" data-etiquette={e}>{etiquettes[e]}</span>) : <span className="a27-ligne-info">{t("contact_sans_projet")}</span>}
                    {c.rdv !== "panne" && c.rdv !== "absent" && c.rdv[0] ? <span className="a27-ligne-info"><TexteEntier texte={t("contact_rdv_le", { date: formatDateTime(c.rdv[0].le, langue) })} /></span> : null}
                  </p>
                  <h3><Link href={`/admin/contacts/${c.reference}`} className="a27-lien a27-bien-titre">{c.nom ?? c.reference}</Link></h3>
                  <p className="a27-ligne-info">{r || t("contact_recherche_vide")}</p>
                </div>
                <button type="button" className="a27-btn a27-btn-doux" aria-expanded={ouvert} aria-label={t(ouvert ? "contact_fermer_nom" : "contact_apercu_nom", { nom: c.nom ?? c.reference })} onClick={() => { annuler(); setVu({ reference: c.reference, garde: !ouvert }); }}>{t(ouvert ? "fermer" : "contact_apercu")}</button>
              </div>
              {ouvert ? <div className="a27-apercu-ligne"><Apercu c={c} /></div> : null}
            </li>
          );
        })}
      </ul>
      <aside className="a27-bloc a27-apercu-cote" aria-label={t("contact_apercu_nom", { nom: choisi.nom ?? choisi.reference })}>
        <h3 className="a27-bien-titre">{choisi.nom ?? choisi.reference}</h3>
        <Apercu c={choisi} />
      </aside>
    </div>
  );
}

/** Tout ce qui est note sur la personne, en clair ; rien d'invente : ce qui manque est dit. */
function Apercu({ c }: { c: ContactVu }) {
  const t = useTranslations("admin_2027");
  const tl = useTranslations("admin_listes");
  const langue = useLocale();
  const etiquettes = nomsEtiquettes(t);
  const types = nomsTypes(t as (cle: string) => string);
  const date = (iso: string) => formatDateTime(iso, langue);
  const biens = (l: string[]) => l.map((x) => lib(tl,"types_bien_recherche", x)).join(", ");
  const d = c.derniere;
  const lignes: [string, string, ReactNode][] = [
    ["projet", t("contact_projet"), c.etiquettes.length ? `${c.etiquettes.map((e) => etiquettes[e]).join(", ")}${c.deduit ? ` (${t("contact_deduit")})` : ""}` : t("contact_sans_projet")],
    ["cherche", t("contact_cherche"), [biens(c.types), c.chambres ? t("contact_chambres", { n: c.chambres }) : ""].filter(Boolean).join(", ") || t("contact_non_note")],
    ["budget", t("contact_budget"), budgetDe(t, c, langue) ?? t("contact_non_note")],
    ["commune", t("contact_communes"), c.communes.join(", ") || t("contact_non_note")],
    ...(c.vend.types.length || c.vend.commune || c.vend.prix ? [["vend", t("contact_vend"), [biens(c.vend.types), c.vend.commune, c.vend.prix ? formatPrice(c.vend.prix, langue) : ""].filter(Boolean).join(", ")] as [string, string, ReactNode]] : []),
    ["derniere", t("contact_derniere"), d === "panne" ? t("contact_panne") : d ? t("contact_action_le", { quoi: d.rdv ? types[d.type as keyof typeof types] : lib(tl,"types_echange", d.type), date: date(d.le) }) : t("contact_aucune")],
    ["prochaine", t("contact_prochaine"), !c.prochaine ? t("contact_aucune") : c.prochaine.le ? <>{t("contact_action_le", { quoi: c.prochaine.texte, date: date(c.prochaine.le) })}{c.prochaine.retard ? <strong> {t("contact_retard")}</strong> : null}</> : c.prochaine.texte],
    ["rdv", t("contact_rdv"), c.rdv === "absent" ? <TexteEntier texte={t("agenda_sql")} /> : c.rdv === "panne" ? t("contact_panne") : c.rdv.length ? <ul>{c.rdv.map((r, i) => <li key={`${r.le}${i}`}>{t("contact_action_le", { quoi: types[r.type], date: date(r.le) })}</li>)}</ul> : t("contact_aucun")],
    ["demande", t("contact_demande"), c.demande ? [c.demande.le ? date(c.demande.le) : "", c.demande.origine, c.demande.bien].filter(Boolean).join(", ") : t("contact_aucune")],
    ["etape", t("contact_etape"), nomsEtapes(t)[c.etape]],
    ["compatibles", t("contact_compatibles"), c.compatibles ? t("biens_nombre", { n: c.compatibles }) : t("contact_aucun")],
    ["telephone", t("contact_telephone"), c.telephone ? <a href={`tel:${c.telephone.replace(/[^\d+]/g, "")}`} className="a27-lien">{c.telephone}</a> : t("contact_non_note")],
    ["email", t("contact_email"), c.email ?? t("contact_non_note")],
    ["langue", t("contact_langue"), lib(tl,"langues", c.langue)],
  ];
  return (
    <>
      <dl className="a27-apercu">{lignes.map(([cle, nom, valeur]) => <div key={cle} data-apercu={cle}><dt><TexteEntier texte={nom} /></dt><dd>{valeur}</dd></div>)}</dl>
      <p className="a27-actions"><Link href={`/admin/contacts/${c.reference}`} className="a27-btn">{t("contact_ouvrir")}</Link></p>
    </>
  );
}
