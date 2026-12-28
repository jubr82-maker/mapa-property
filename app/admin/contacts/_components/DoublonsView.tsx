// Chantier 2B (dec. 2026) : doublons possibles (maquette 3). Sans parametre :
// paires detectees ; avec ?a=C-...&b=C-... : comparaison ligne par ligne.
// Vue sans acces a la base.
import Link from "next/link";
import { useTranslations } from "next-intl";
import { dateCourte } from "@/lib/crm/contacts-outils";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { FusionForm, type LigneComparaison } from "./FusionForm";
import { budget, lib, morceauxRecherche, nomAffiche, type Recherche, type T } from "./format";
import { TexteEntier } from "@/components/ui/NomPropre";
import { Retour } from "@/app/admin/_k/Retour";

export type FicheComparee = Recherche & {
  reference: string;
  nom: string | null;
  prenom: string | null;
  telephone: string | null;
  email: string | null;
  adresse: string | null;
  roles: string[];
  options_bien: string[];
  consentement_offres: boolean | null;
  consentement_le: string | null;
  langue: string;
  source: string | null;
  origine_table: string | null;
};

export type DoublonsProps =
  | { mode: "liste"; paires: { a: string; b: string; nomA: string | null; nomB: string | null; motifs: string[] }[]; sql50: boolean; cle: boolean }
  | { mode: "comparaison"; a: FicheComparee; b: FicheComparee; motifs: string[]; ecartee: boolean; sql50: boolean; cle: boolean };

const CHAMPS = ["nom", "prenom", "telephone", "email", "adresse", "roles", "recherche", "budget", "consentement", "langue", "source"] as const;

function valeur(t: T, tl: T, c: FicheComparee, champ: (typeof CHAMPS)[number]): string {
  switch (champ) {
    case "roles": return c.roles.map((r) => lib(tl, "roles_contact", r)).join(", ");
    case "recherche": return morceauxRecherche(t, tl, { ...c, budget_min: null, budget_max: null }).join(", ");
    case "budget": return budget(t, c.budget_min, c.budget_max);
    case "consentement":
      return c.consentement_offres === null ? "" : c.consentement_offres ? (c.consentement_le ? t("consentement_oui_depuis", { date: dateCourte(c.consentement_le) }) : t("oui")) : t("non");
    case "langue": return lib(tl, "langues", c.langue);
    case "source": return lib(tl, "sources_contact", c.source);
    default: return c[champ] ?? "";
  }
}

export function DoublonsView(props: DoublonsProps) {
  const t = useTranslations("admin_contacts");
  const tl = useTranslations("admin_listes");
  const motifs = (m: string[]) => {
    const l = m.map((x) => lib(tl, "motifs_doublon", x));
    return l.map((x, i) => (i ? x.toLowerCase() : x)).join(", ");
  };

  if (props.mode === "liste") {
    return (
      <div className="k-page">
        <Retour parent="/admin/contacts" />
        <p className="k-lbl">
          <Link href="/admin/contacts" className="k-a-plain">{t("titre")}</Link> / {t("fil_doublons")}
        </p>
        <h1 className="k-h1">{t("doublons_titre")}</h1>
        {!props.sql50 ? <p className="k-band k-band-jaune">{t("etat_sql50")}</p> : null}
        {!props.cle ? <p className="k-band k-band-orange">{t("etat_cle")}</p> : null}
        <div className="k-section">
          {props.paires.length === 0 && props.sql50 && props.cle ? <ListeVide cle="contacts.doublons" /> : null}
          {props.paires.map((p) => (
            <div key={`${p.a}-${p.b}`} className="k-r k-r3">
              <span>
                <strong style={{ fontWeight: 600 }}><TexteEntier texte={nomAffiche(t, { nom: p.nomA, prenom: null })} /></strong> <span className="k-ref">{p.a}</span>
                {" · "}
                <strong style={{ fontWeight: 600 }}><TexteEntier texte={nomAffiche(t, { nom: p.nomB, prenom: null })} /></strong> <span className="k-ref">{p.b}</span>
              </span>
              <span className="k-warn">{motifs(p.motifs)}</span>
              <Link href={`/admin/contacts/doublons?a=${p.a}&b=${p.b}`} className="k-a">{t("comparer")}</Link>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const { a, b } = props;
  const lignes: LigneComparaison[] = CHAMPS.map((champ) => {
    const va = valeur(t, tl, a, champ);
    const vb = valeur(t, tl, b, champ);
    return { champ, libelle: t(`fusion_champ.${champ}`), a: va, b: vb, diff: va !== vb };
  });
  const origineB = b.origine_table ? lib(tl, "origines_reprise", b.origine_table) : b.source ? lib(tl, "sources_contact", b.source) : "";

  return (
    <div className="k-page">
      <header className="k-stack">
        <Retour parent="/admin/contacts/doublons" />
        <p className="k-lbl">
          <Link href="/admin/contacts" className="k-a-plain">{t("titre")}</Link> / {t("doublon_possible")}
        </p>
        <h1 className="k-h1"><TexteEntier texte={t("comparaison_titre")} /></h1>
        <p className="kc-motifs">
          {props.motifs.length ? <strong>{motifs(props.motifs)}</strong> : null}
          {origineB ? `${t("comparaison_origine", { origine: origineB })} ` : ""}
          {t("comparaison_aide")}
        </p>
      </header>
      {!props.sql50 ? <p className="k-band k-band-jaune">{t("etat_sql50")}</p> : null}
      {!props.cle ? <p className="k-band k-band-orange">{t("etat_cle")}</p> : null}
      {props.ecartee ? <p className="k-band k-band-gris">{t("paire_ecartee")}</p> : null}

      <div className="k-scroll">
        <div className="k-tw kc-tw-cmp">
          <div className="kc-cmp kc-cmp-tete" style={{ paddingBottom: 12 }}>
            <span />
            <div style={{ minWidth: 0 }}>
              <p className="k-lbl" style={{ marginBottom: 4 }}>{t("fiche_a", { ref: a.reference })}</p>
              <p className="kc-cmp-titre"><TexteEntier texte={nomAffiche(t, a)} /></p>
            </div>
            <div style={{ minWidth: 0 }}>
              <p className="k-lbl" style={{ marginBottom: 4 }}>{origineB ? t("fiche_b_origine", { ref: b.reference, origine: origineB.toLowerCase() }) : t("fiche_b", { ref: b.reference })}</p>
              <p className="kc-cmp-titre"><TexteEntier texte={nomAffiche(t, b)} /></p>
            </div>
          </div>
          <FusionForm key={`${a.reference}-${b.reference}`} a={a.reference} b={b.reference} lignes={lignes} desactive={!props.sql50 || !props.cle} />
        </div>
      </div>
    </div>
  );
}
