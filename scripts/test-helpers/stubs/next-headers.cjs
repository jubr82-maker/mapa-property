// Doublure de next/headers pour les tests (voir fake-next.ts).
const s = () => globalThis.__fakeSession;
exports.cookies = async () => ({
  getAll: () => [...s().cookies].map(([name, v]) => ({ name, value: v.value })),
  get: (name) => (s().cookies.has(name) ? { name, value: s().cookies.get(name).value } : undefined),
  has: (name) => s().cookies.has(name),
  set: (name, value, options) => s().cookies.set(name, { value, options }),
  delete: (name) => s().cookies.delete(typeof name === "string" ? name : name.name),
});
exports.headers = async () => new Headers(s().headers);
exports.draftMode = async () => ({ isEnabled: false });
