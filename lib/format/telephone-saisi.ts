// Numero tape dans le champ telephone (audit du 28 dec. 2026). Un visiteur
// peut taper le numero complet (« +33 6... » ou « 0033 6... ») dans la case du
// numero national : le pays affiche et la longueur demandee suivent alors
// l'indicatif tape, pas celui du menu.
import { decouperNumero } from "@/lib/geo/indicatifs";
import { phoneMinDigits } from "@/lib/countries";

export type SaisieTelephone = {
  /** Pays a afficher et a enregistrer. */
  code: string;
  /** Numero sans son indicatif, tel que tape. */
  national: string;
  /** Des chiffres sont tapes, mais pas assez pour ce pays. */
  tropCourt: boolean;
};

export function lireSaisie(code: string, tape: string): SaisieTelephone {
  const lu = /^\s*(?:\+|00)/.test(tape) ? decouperNumero(tape, code, code) : { code, national: tape };
  const chiffres = lu.national.replace(/\D/g, "").length;
  return { ...lu, tropCourt: /\d/.test(tape) && chiffres < phoneMinDigits(lu.code) };
}
