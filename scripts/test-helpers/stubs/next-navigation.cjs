// Doublure de next/navigation pour les tests (voir fake-next.ts).
const stop = (digest) => {
  const e = new Error(digest);
  e.digest = digest;
  throw e;
};
exports.redirect = (url) => stop(`NEXT_REDIRECT;push;${url}`);
exports.permanentRedirect = (url) => stop(`NEXT_REDIRECT;replace;${url}`);
exports.notFound = () => stop("NEXT_HTTP_ERROR_FALLBACK;404");
exports.useRouter = () => ({ push() {}, refresh() {}, replace() {} });
// CHEMIN_TEST : adresse de la page rendue, si le controle en a besoin.
exports.usePathname = () => process.env.CHEMIN_TEST || "/admin";
exports.useSearchParams = () => new URLSearchParams();
exports.useParams = () => ({});
