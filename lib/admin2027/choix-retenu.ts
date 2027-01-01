// Choix d'apparence montre tout de suite, puis retenu par le serveur (janv.
// 2027). Module pur. Refus ou panne : le dernier choix accepte revient a
// l'ecran, et le motif est dit une seule fois.
export type Refus = "session" | "echec";
type Reponse = { ok: true } | { ok: false; erreur: string };
export type ChoixRetenu<T> = {
  choisir: (v: T) => Promise<void>;
  /** Choix deja accepte par le serveur sans passer par `choisir`. */
  accepter: (v: T) => void;
};

export function choixRetenu<T>(depart: T, o: { appliquer: (v: T) => void; envoyer: (v: T) => Promise<Reponse>; dire: (r: Refus | null) => void }): ChoixRetenu<T> {
  let accepte = depart;
  let dernier = 0;
  return {
    choisir: async (v) => {
      const n = ++dernier;
      o.appliquer(v);
      o.dire(null);
      const r = await o.envoyer(v).catch((): Reponse => ({ ok: false, erreur: "echec" }));
      if (r.ok) {
        accepte = v;
        return;
      }
      // Un choix plus recent est deja a l'ecran : sa propre reponse decidera.
      if (n !== dernier) return;
      o.appliquer(accepte);
      o.dire(r.erreur === "session" ? "session" : "echec");
    },
    accepter: (v) => {
      accepte = v;
      if (!dernier) o.appliquer(v);
    },
  };
}
