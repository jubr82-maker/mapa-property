// Barriere IA (15 dec. 2026) : affichage du rapport du jour dans l'admin
// (memes textes que l'e-mail, lib/security/rapport-quotidien.ts). Server
// Component : aucune donnee de client, seulement references et nombres.
import Link from "next/link";
import type { Etat, RapportAffiche } from "@/lib/security/rapport-quotidien";
import { TexteEntier } from "@/components/ui/NomPropre";
import { lienRappelKyc } from "@/lib/crm/kyc4-listes";

// Couleurs par etat (rapport du jour), assez foncees pour le texte blanc :
// contraste de 4,5 pour 1 au moins (IA97).
export const CLASSE_ETAT: Record<Etat, string> = { vert: "bg-emerald-700", orange: "bg-orange-700", rouge: "bg-red-600" };
const BORD_ETAT: Record<Etat, string> = { vert: "border-l-emerald-700", orange: "border-l-orange-700", rouge: "border-l-red-600" };

export function PastilleEtat({ etat, libelle }: { etat: Etat; libelle: string }) {
  return <span className={`inline-block min-w-24 rounded-full px-3 py-1 text-center text-xs font-bold text-white ${CLASSE_ETAT[etat]}`}>{libelle}</span>;
}

export function RapportVue({ rapport, libelles }: { rapport: RapportAffiche; libelles: { etat: Record<Etat, string>; ouvrir: string } }) {
  return (
    <div className="space-y-5">
      {rapport.rien ? <p className={`rounded-xl px-4 py-3 font-bold text-white ${CLASSE_ETAT.vert}`}><TexteEntier texte={rapport.rien} /></p> : null}
      {rapport.blocs.map((b) => (
        <section key={b.cle} className={`rounded-2xl border border-l-8 border-[#3D4F63]/15 bg-white ${BORD_ETAT[b.etat]}`}>
          <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <h2 className="font-display text-xl font-bold text-[#3D4F63]">{b.titre}</h2>
            <PastilleEtat etat={b.etat} libelle={libelles.etat[b.etat]} />
          </header>
          <ul className="divide-y divide-[#3D4F63]/10 border-t border-[#3D4F63]/10">
            {b.lignes.map((l) => (
              <li key={l.cle} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3 text-sm text-[#3D4F63]">
                <div className="min-w-0 flex-1">
                  <p className="flex items-start gap-2">
                    <span aria-hidden className={`mt-1.5 inline-block size-2.5 shrink-0 rounded-full ${CLASSE_ETAT[l.etat]}`} />
                    <span className="sr-only">{libelles.etat[l.etat]}</span>
                    <TexteEntier texte={l.texte} />
                  </p>
                  {l.refs.length ? (
                    <ul className="mt-1 space-y-0.5 pl-4 font-mono text-xs text-[#3D4F63]/80">
                      {l.refs.map((r) => {
                        // Fiche KYC en 4 etapes : un dossier mene a l'etape exacte de la fiche.
                        const lien = b.cle === "kyc" ? lienRappelKyc(l.cle, r) : null;
                        return <li key={r}>{lien ? <Link href={lien} className="underline underline-offset-2">{r}</Link> : r}</li>;
                      })}
                    </ul>
                  ) : null}
                  {l.rappel ? <p className="mt-1 pl-4 font-bold text-orange-700"><TexteEntier texte={l.rappel} /></p> : null}
                </div>
                <Link href={l.lien} className="font-mono text-xs uppercase tracking-[0.15em] text-[#3D4F63] underline underline-offset-4 hover:no-underline">
                  {libelles.ouvrir}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
