// E-mails clients (16 dec. 2026) : calendrier des brouillons de fetes.
// Fonctions pures (sans base, sans reseau). Un brouillon est prepare
// automatiquement quand sa fenetre commence ; rien ne part sans le clic de
// Julien. Dates du jour de Luxembourg (AAAA-MM-JJ).

/** Dimanche de Paques (calendrier gregorien, algorithme de Meeus, Jones et Butcher), AAAA-MM-JJ. */
export function paques(annee: number): string {
  const a = annee % 19;
  const b = Math.floor(annee / 100);
  const c = annee % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31);
  const jour = ((h + l - 7 * m + 114) % 31) + 1;
  return `${annee}-${String(mois).padStart(2, "0")}-${String(jour).padStart(2, "0")}`;
}

const jourIso = (annee: number, mois: number, jour: number) => `${annee}-${String(mois).padStart(2, "0")}-${String(jour).padStart(2, "0")}`;
function decaler(iso: string, jours: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
}

/** Une fete : modele, premier et dernier jour ou le brouillon est propose. */
export type FeteAnnee = { modele: string; cle: string; du: string; au: string };

/**
 * Fenetres de l'annee : Nouvel An debut janvier ; Paques selon la date
 * calculee (deux semaines avant) ; Fete nationale avant le 23 juin ; ete fin
 * juin ; rentree debut septembre ; automne mi-octobre ; Saint-Nicolas debut
 * decembre ; Noel mi-decembre.
 */
export function fetesDe(annee: number): FeteAnnee[] {
  const p = paques(annee);
  const f = (modele: string, du: string, au: string): FeteAnnee => ({ modele, cle: `${modele}-${annee}`, du, au });
  return [
    f("voeux", jourIso(annee, 1, 2), jourIso(annee, 1, 15)),
    f("printemps", decaler(p, -14), decaler(p, -1)),
    f("fete-nationale", jourIso(annee, 6, 12), jourIso(annee, 6, 22)),
    f("ete", jourIso(annee, 6, 24), jourIso(annee, 7, 8)),
    f("rentree", jourIso(annee, 9, 1), jourIso(annee, 9, 12)),
    f("automne", jourIso(annee, 10, 12), jourIso(annee, 10, 24)),
    f("saint-nicolas", jourIso(annee, 12, 1), jourIso(annee, 12, 5)),
    f("fin-annee", jourIso(annee, 12, 12), jourIso(annee, 12, 23)),
  ];
}

/** Fetes dont la fenetre contient ce jour (AAAA-MM-JJ, Luxembourg). */
export function fetesDuJour(jour: string): FeteAnnee[] {
  const annee = Number(jour.slice(0, 4));
  if (!Number.isInteger(annee)) return [];
  return fetesDe(annee).filter((x) => x.du <= jour && jour <= x.au);
}

/** Jour de Luxembourg (AAAA-MM-JJ) d'un instant. */
export function jourLux(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Luxembourg", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
