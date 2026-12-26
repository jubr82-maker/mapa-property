// Serie 6 : next/root-params n'existe qu'une fois compile par Next. Hors de Next,
// la langue de l'adresse est celle posee par le test (aucune par defaut).
exports.locale = async () => globalThis.__langueAdresseTest;
