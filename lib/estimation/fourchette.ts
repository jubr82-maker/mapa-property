/** Prix bas, median, haut dans cet ordre (audit du 28 dec. 2026, I68). */
export const fourchetteDansLOrdre = (bas: number, median: number, haut: number): boolean => bas <= median && median <= haut;
