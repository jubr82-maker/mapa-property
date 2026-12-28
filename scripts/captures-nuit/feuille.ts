// Feuille de style des captures hors ligne, comme sur le vrai site :
//   - site public : app/globals.css seul ;
//   - admin : app/globals.css, puis app/admin/admin-tailwind.css COMPILE, puis
//     les feuilles de l'admin, dans l'ordre de app/admin/layout.tsx.
// Defaut corrige le 27 dec. 2026 : app/globals.css ecarte le code de l'admin
// (« @source not "./admin" »), et admin-tailwind.css etait colle sans etre
// compile. Les classes propres a l'admin manquaient, dont la grille du menu
// (md:grid-cols-[260px_1fr]) : le menu passait au-dessus du contenu.
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const FEUILLES_ADMIN = ["app/admin/admin-theme.css", "app/admin/admin-mobile.css", "app/admin/admin-menu.css", "app/admin/nuit.css", "app/admin/aide.css","app/admin/emails/_components/emails.css", "app/admin/alertes-securite/_components/alertes-securite.css", "app/admin/reseaux/_components/reseaux.css"];

export async function feuilles(racine: string): Promise<{ publique: string; admin: string }> {
  const lire = (p: string) => readFileSync(path.join(racine, p), "utf8");
  const compiler = async (p: string) => {
    const f = path.join(racine, p);
    return (await postcss([tailwind({ base: racine }) as postcss.AcceptedPlugin]).process(lire(p), { from: f })).css;
  };
  const police = (x: string) => pathToFileURL(path.join(racine, "public/fonts", x)).href;
  const faces = `@font-face{font-family:"Big Shoulders";src:url("${police("BigShouldersDisplay-Bold.ttf")}");font-weight:500 900}@font-face{font-family:"Archivo";src:url("${police("Archivo-Regular.ttf")}");font-weight:300 500}@font-face{font-family:"Archivo";src:url("${police("Archivo-SemiBold.ttf")}");font-weight:600 900}:root{--font-display:"Big Shoulders";--font-sans:"Archivo"}`;
  const [site, tailwindAdmin] = await Promise.all([compiler("app/globals.css"), compiler("app/admin/admin-tailwind.css")]);
  const publique = [faces, site].join("\n");
  return { publique, admin: [publique, tailwindAdmin, ...FEUILLES_ADMIN.map(lire)].join("\n") };
}
