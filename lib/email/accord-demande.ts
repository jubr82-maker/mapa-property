// Accord du client pour recevoir l'avis de valeur ou le rapport (A38). Un
// accord inconnu n'est pas un accord. La route d'estimation garde une copie
// dans `inputs` quand la colonne `consent` manque ; un refus ecrit dans la
// colonne l'emporte toujours. Une demande saisie par Julien dans l'admin n'a
// pas de case a cocher : c'est lui qui repond de l'accord.
export function accordDemande(d: { consent: boolean | null; inputs?: Record<string, unknown> | null }): boolean {
  if (typeof d.consent === "boolean") return d.consent;
  return d.inputs?.rgpdConsent === true || d.inputs?.manual_admin === true;
}
