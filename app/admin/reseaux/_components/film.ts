// Petite animation sans visage (25 dec. 2026), fabriquee dans le navigateur a
// partir des images de la publication : apparition de gauche a droite, puis
// fondu vers l'image suivante. Aucun paquet, aucun envoi. Si l'appareil ne
// sait pas enregistrer une video, la fonction rend null et les images restent.
const L = 1080;
const H = 1920;
const PAR_IMAGE_MS = 3500;

const TYPES = ["video/mp4;codecs=avc1.42E028", "video/mp4", "video/webm;codecs=vp9", "video/webm"];

export async function fabriquerFilm(fichiers: File[], toile: HTMLCanvasElement): Promise<File | null> {
  const type = typeof MediaRecorder === "undefined" ? undefined : TYPES.find((x) => MediaRecorder.isTypeSupported(x));
  const c = toile.getContext("2d");
  if (!type || !c || typeof toile.captureStream !== "function" || !fichiers.length) return null;
  const images = await Promise.all(fichiers.map((f) => createImageBitmap(f)));
  toile.width = L;
  toile.height = H;
  const fond = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!fond) return null;
  // Couleur du fond lue dans l'image : jamais de noir avant la premiere apparition.
  fond.drawImage(images[0], 0, 0);
  const [r, v, b] = fond.getImageData(2, 2, 1, 1).data;
  const couleur = `rgb(${r}, ${v}, ${b})`;
  const morceaux: Blob[] = [];
  const enregistreur = new MediaRecorder(toile.captureStream(30), { mimeType: type, videoBitsPerSecond: 8_000_000 });
  enregistreur.ondataavailable = (e) => { if (e.data.size) morceaux.push(e.data); };
  const fini = new Promise<void>((ok, ko) => { enregistreur.onstop = () => ok(); enregistreur.onerror = () => ko(new Error("film")); });
  const doux = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  const dessiner = (ms: number) => {
    const n = Math.min(images.length - 1, Math.floor(ms / PAR_IMAGE_MS));
    const dans = ms - n * PAR_IMAGE_MS;
    c.globalAlpha = 1;
    if (n === 0) {
      c.fillStyle = couleur;
      c.fillRect(0, 0, L, H);
      c.save();
      c.beginPath();
      c.rect(0, 0, L * doux(dans / 1400), H);
      c.clip();
      c.drawImage(images[0], 0, 0, L, H);
      c.restore();
    } else {
      c.drawImage(images[n - 1], 0, 0, L, H);
      c.globalAlpha = doux(dans / 700);
      c.drawImage(images[n], 0, 0, L, H);
    }
  };
  dessiner(0);
  enregistreur.start();
  const debut = performance.now();
  await new Promise<void>((ok) => {
    const pas = () => {
      const ms = performance.now() - debut;
      dessiner(Math.min(ms, images.length * PAR_IMAGE_MS - 1));
      if (ms < images.length * PAR_IMAGE_MS) requestAnimationFrame(pas);
      else ok();
    };
    requestAnimationFrame(pas);
  });
  enregistreur.stop();
  await fini;
  images.forEach((i) => i.close());
  const mp4 = type.startsWith("video/mp4");
  return new File(morceaux, `mapa-property.${mp4 ? "mp4" : "webm"}`, { type: mp4 ? "video/mp4" : "video/webm" });
}
