// Moteur commun de la suite de securite (28 dec. 2026, H13) : chaque controle
// est nomme, chaque partie est protegee. Une partie qui s'arrete sur une erreur
// (fichier deplace, import casse) compte comme un echec et n'empeche ni les
// autres parties, ni le resume. Utilise par test-security.ts et par
// scripts/test-securite-statique.mts. Aucun effet a l'import.
export type Resultat = { section: string; name: string; ok: boolean; detail?: string };
export type Check = (name: string, ok: boolean, detail?: string) => void;
export type Moteur = {
  resultats: Resultat[];
  check: Check;
  /** Lance une partie : une erreur devient un echec nomme, jamais un arret. */
  partie: (section: string, fn: () => void | Promise<void>) => Promise<void>;
  /** Affiche les echecs et le resume ; rend le code de sortie (0 ou 1). */
  resumer: (ecrire: (ligne: string) => void, toutMontrer?: boolean) => number;
};

export function creerMoteur(): Moteur {
  const resultats: Resultat[] = [];
  let section = "Hors partie";
  const check: Check = (name, ok, detail) => {
    resultats.push({ section, name, ok: ok === true, detail: ok === true ? undefined : detail });
  };
  return {
    resultats,
    check,
    async partie(nom, fn) {
      section = nom;
      const avant = resultats.length;
      try {
        await fn();
        if (resultats.length === avant) check("partie vide : aucun controle n'a eu lieu", false);
      } catch (e) {
        section = nom;
        check("partie interrompue par une erreur : ses controles suivants n'ont PAS eu lieu", false, e instanceof Error ? e.message || String(e.stack ?? e.name).slice(0, 600) : String(e));
      }
    },
    resumer(ecrire, toutMontrer = false) {
      let courante = "";
      for (const r of resultats) {
        if (r.section !== courante) {
          courante = r.section;
          ecrire(`\n${courante}`);
        }
        if (!r.ok || toutMontrer) ecrire(`  ${r.ok ? "OK  " : "ECHEC"} ${r.name}${r.detail ? `\n         ${r.detail}` : ""}`);
      }
      const parSection = new Map<string, [number, number]>();
      for (const r of resultats) {
        const [ok, n] = parSection.get(r.section) ?? [0, 0];
        parSection.set(r.section, [ok + (r.ok ? 1 : 0), n + 1]);
      }
      ecrire("\nResume");
      for (const [s, [ok, n]] of parSection) ecrire(`  ${s.padEnd(40)} ${ok}/${n}`);
      const echecs = resultats.filter((r) => !r.ok).length;
      ecrire(`\n${resultats.length - echecs}/${resultats.length} controles reussis${echecs ? `, ${echecs} ECHEC(S)` : ""}`);
      return echecs || !resultats.length ? 1 : 0;
    },
  };
}
