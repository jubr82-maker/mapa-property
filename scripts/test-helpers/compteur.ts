// Compte les essais d'un controle (audit du 28 dec. 2026, H24). Un essai en
// echec est affiche et compte, les suivants tournent quand meme, et le script
// sort en erreur. Le nombre d'echecs affiche est donc toujours le vrai.
//   const { test, fin } = compteur();
//   await test("nom", () => ...);
//   await fin();
// Un script qui n'arrive pas jusqu'a fin(), ou sans aucun essai, est en echec.
export function compteur() {
  let pass = 0;
  let termine = false;
  const echecs: string[] = [];
  const enCours: Promise<void>[] = [];
  process.on("exit", () => {
    if (termine) return;
    console.error("FAIL controle interrompu avant la fin");
    process.exitCode = 1;
  });
  /** Un essai asynchrone lance sans « await » est attendu par fin(). */
  function test(nom: string, fn: () => unknown): Promise<void> {
    const bien = () => {
      pass++;
      console.log(`PASS ${nom}`);
    };
    const mal = (e: unknown) => {
      echecs.push(nom);
      console.error(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
    };
    let p: Promise<void>;
    try {
      const r = fn();
      if (r instanceof Promise) p = r.then(bien, mal);
      else {
        bien();
        p = Promise.resolve();
      }
    } catch (e) {
      mal(e);
      p = Promise.resolve();
    }
    enCours.push(p);
    return p;
  }
  async function fin(): Promise<void> {
    await Promise.all(enCours);
    termine = true;
    console.log(`${pass} PASS, ${echecs.length} FAIL`);
    if (echecs.length || pass === 0) process.exitCode = 1;
  }
  return { test, fin };
}
