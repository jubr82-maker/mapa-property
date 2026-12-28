/**
 * Logo MAPA Property : la version depend du fond (28 dec. 2026).
 *
 *   <Logo fond="auto" />    fond du site : creme le jour, sapin la nuit
 *   <Logo fond="cuivre" />  fond fixe : creme, blanc, cuivre ou sapin
 *   <Logo fond="photo" />   logo cuivre sur un bandeau sapin
 *
 * Regle et fichiers : lib/brand/logo.ts. Aucun filtre CSS, aucun JavaScript :
 * en "auto", les deux logos sont dans la page et la classe `.dark` de <html>
 * montre le bon (avant, le logo de nuit apparaissait un instant en mode jour).
 */
import Image from "next/image";
import { logoPourFond, type FichierLogo, type FondDuLogo } from "@/lib/brand/logo";

type LogoProps = {
  /** Hauteur en px. Largeur derivee des proportions du fichier. */
  height?: 32 | 40 | 44 | 48 | 56 | 64 | 76 | 80 | 96;
  /** Fond sur lequel le logo est pose ; "auto" suit le mode jour ou nuit. */
  fond: FondDuLogo | "auto";
  className?: string;
  priority?: boolean;
  /** "eager" : charge sans attendre, SANS preload ni priorite reseau. */
  loading?: "eager" | "lazy";
};

export function Logo({ height = 48, fond, className = "", priority = false, loading }: LogoProps) {
  const image = (logo: FichierLogo, classe: string, chargement: LogoProps["loading"]) => (
    <Image
      src={logo.src}
      alt="MAPA Property"
      width={Math.round((height * logo.largeur) / logo.hauteur)}
      height={height}
      priority={priority}
      loading={priority ? undefined : chargement}
      // Sans priorite : React prechargerait sinon toute image non differee
      // du haut de page (logos mobile et ordinateur) en concurrence avec
      // l'image principale.
      fetchPriority={priority ? undefined : "low"}
      // Quotas Vercel (oct. 2026) : logo du dossier public servi tel quel,
      // sans transformation (cache immuable d'un an).
      unoptimized
      className={`${classe} ${className}`.trim()}
    />
  );
  if (fond === "auto") {
    // Le logo cache est differe : le navigateur ne le telecharge pas.
    return (
      <>
        {image(logoPourFond("creme"), "dark:hidden", "lazy")}
        {image(logoPourFond("sapin"), "hidden dark:block", loading)}
      </>
    );
  }
  if (fond === "photo") return <span className="inline-flex bg-bg-contrast px-4 py-3">{image(logoPourFond(fond), "", loading)}</span>;
  return image(logoPourFond(fond), "", loading);
}
