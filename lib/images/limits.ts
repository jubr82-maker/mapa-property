// lib/images/limits.ts : constante partagee client + serveur. Fichier
// volontairement sans dependance : lib/images/process-upload.ts importe
// `sharp` (module natif Node) et ne doit jamais etre importe depuis un
// composant client.
//
// 20 Mo : taille d'une photo CHOISIE sur l'appareil, avant sa reduction dans le
// navigateur (lib/image-compress.ts). Les photos iPhone depassent rarement
// 15 Mo. Ce n'est pas la taille d'un envoi : l'hebergeur coupe toute requete de
// plus de 4,5 Mo, quel que soit bodySizeLimit dans next.config.ts (audit du
// 28 dec. 2026, E33). Une photo que le navigateur ne sait pas reduire (HEIC
// hors de Safari) et de plus de 4,5 Mo est donc refusee par l'hebergeur.
export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
export const MAX_PHOTO_MB = 20;
