// Doublure de next/cache pour les tests (voir fake-next.ts).
const note = (x) => globalThis.__fakeSession.revalidated.push(String(x));
exports.revalidatePath = (p) => note(p);
exports.revalidateTag = (t) => note(`tag:${t}`);
exports.updateTag = (t) => note(`tag:${t}`);
exports.unstable_cache = (fn) => fn;
exports.unstable_noStore = () => undefined;
exports.cacheLife = () => undefined;
exports.cacheTag = () => undefined;
