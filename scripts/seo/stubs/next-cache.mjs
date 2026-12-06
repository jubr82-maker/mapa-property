// Faux next/cache pour la mesure des metadonnees (aucun cache, aucun reseau).
export const unstable_cache = (fn) => fn;
export const revalidateTag = () => {};
export const revalidatePath = () => {};
export const unstable_noStore = () => {};
export const cacheTag = () => {};
export const cacheLife = () => {};
