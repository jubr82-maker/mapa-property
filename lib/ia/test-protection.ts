// Page « Tester la protection des noms » (27 dec. 2026) : ce qu'une IA
// verrait d'un texte. Fonction pure, serveur seulement, AUCUN appel a une IA,
// aucune ecriture, aucun journal : le texte n'est ni garde ni envoye.
//
// Memes barrieres que le point de passage unique (lib/ia/passerelle.ts) :
//   - lib/ia/barrieres.ts : formule qui introduit une personne, nom d'un
//     contact de la base (index de lib/ia/contacts-base.ts), telephone,
//     e-mail, IBAN, adresse exacte, numero cadastral, date de naissance ;
//   - lib/ia/nettoyage.ts : mots qui suivent une formule (jusqu'a trois).
// En vrai, la premiere barriere touchee BLOQUE tout l'envoi. Ici, chaque
// passage touche est masque puis le texte est relu, jusqu'a ce qu'aucune
// barriere ne reagisse : on voit tous les passages et leur raison.
import { barrieres, trouverContacts, type Blocage, type IndexContacts } from "@/lib/ia/barrieres";
import { motsApresFormule } from "@/lib/ia/nettoyage";

import { TEXTE_MAX, type Morceau, type Raison, type ResultatTest } from "@/lib/ia/test-protection-types";

export { TEXTE_MAX, type Morceau, type Raison, type ResultatTest };
const TOURS_MAX = 200;
/** Remplace un passage deja masque : ni lettre, ni chiffre, ni espace. */
const BOUCHE = "\u2022";

const DONNEES: readonly Raison[] = ["telephone", "email", "iban", "adresse", "naissance", "cadastre", "piece"];
function raisonDe(b: Blocage): Raison {
  if (b.barriere !== "donnee") return "nom";
  return (DONNEES as readonly string[]).includes(b.type) ? (b.type as Raison) : "adresse";
}

type Plage = { debut: number; fin: number; raison: Raison };

function fusionner(plages: Plage[]): Plage[] {
  const triees = [...plages].sort((a, b) => a.debut - b.debut || b.fin - a.fin);
  const out: Plage[] = [];
  for (const p of triees) {
    const der = out[out.length - 1];
    if (der && p.debut < der.fin) der.fin = Math.max(der.fin, p.fin);
    else out.push({ ...p });
  }
  return out;
}

function avecBouches(texte: string, plages: readonly Plage[]): string {
  let s = texte;
  for (const p of plages) s = s.slice(0, p.debut) + BOUCHE.repeat(p.fin - p.debut) + s.slice(p.fin);
  return s;
}

/**
 * `index` : noms des contacts de la base (null : liste illisible, la
 * barriere 2 n'est pas faite et la page le dit). `vocabulaire` : mots du
 * site, comme pour le nettoyage d'un texte de visiteur.
 */
export function testerProtection(texte: string, index: IndexContacts | null, vocabulaire?: ReadonlyMap<string, string>): ResultatTest {
  const t = String(texte ?? "").slice(0, TEXTE_MAX);
  let plages: Plage[] = [];
  for (const m of motsApresFormule(t, vocabulaire)) plages.push({ debut: m.debut, fin: m.fin, raison: "nom" });
  if (index) for (const c of trouverContacts(t, index)) plages.push({ debut: c.debut, fin: c.fin, raison: "nom" });
  let bloque = plages.length > 0;
  let complet = false;
  for (let tour = 0; tour < TOURS_MAX; tour++) {
    plages = fusionner(plages);
    const lu = avecBouches(t, plages);
    const b = barrieres(lu, index ? { index } : {});
    if (!b) {
      complet = true;
      break;
    }
    bloque = true;
    const debut = lu.indexOf(b.mot);
    if (!b.mot || debut < 0) break;
    plages.push({ debut, fin: debut + b.mot.length, raison: raisonDe(b) });
  }
  // Au moindre doute (passage introuvable, trop de tours) : rien ne ressort.
  if (!complet) return { morceaux: t ? [{ texte: t, raison: "doute" }] : [], bloque: true };
  plages = fusionner(plages);
  const morceaux: Morceau[] = [];
  let pos = 0;
  for (const p of plages) {
    if (p.debut > pos) morceaux.push({ texte: t.slice(pos, p.debut), raison: null });
    morceaux.push({ texte: t.slice(p.debut, p.fin), raison: p.raison });
    pos = p.fin;
  }
  if (pos < t.length) morceaux.push({ texte: t.slice(pos), raison: null });
  return { morceaux, bloque };
}

/** Texte tel que l'IA le verrait : chaque passage masque remplace par sa raison entre crochets. */
export function texteVuParIA(r: ResultatTest, libelle: (raison: Raison) => string): string {
  return r.morceaux.map((m) => (m.raison ? `[${libelle(m.raison)}]` : m.texte)).join("");
}
