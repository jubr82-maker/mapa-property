// Une preuve en navigateur qui envoie un vrai formulaire, ou qui ouvre l'admin
// avec une session, ne part jamais toute seule (audit du 28 dec. 2026, D37).
// Le serveur local peut etre relie a la vraie base : la demande y serait
// enregistree et des e-mails partiraient. Julien confirme en recopiant
// l'adresse du serveur vise :
//   node scripts/proof-xxx.mjs --confirmer-envoi=localhost:3001
// Sans cela, ou si l'adresse n'est pas une adresse locale : arret, code 2,
// avant l'ouverture du navigateur.
const LOCALES = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Rend null si l'envoi est confirme, sinon la raison du refus. */
export function refusEnvoi(base, args) {
  let u;
  try {
    u = new URL(base);
  } catch {
    return "adresse du serveur illisible";
  }
  if (!LOCALES.has(u.hostname)) return `${u.host} n'est pas un serveur local`;
  if (!args.includes(`--confirmer-envoi=${u.host}`)) return `confirmation absente : ajouter --confirmer-envoi=${u.host}`;
  return null;
}

/** A appeler avant toute ouverture du navigateur. */
export function confirmerEnvoi(base, quoi) {
  const refus = refusEnvoi(base, process.argv.slice(2));
  if (!refus) return;
  console.error(`ARRET : ce script ${quoi}. ${refus}.`);
  console.error("Verifier d'abord que ce serveur n'est pas relie a la vraie base.");
  process.exit(2);
}
