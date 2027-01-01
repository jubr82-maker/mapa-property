"use client";

// Coque de l'admin chargee a la demande (nuit du 28 dec. 2026). app/admin/
// layout.tsx est partage avec la page de connexion : Next.js envoie a TOUTES
// les pages le code des composants que ce fichier importe directement. Les
// noms des rubriques, les liens et les raisons des boutons fermes partaient
// donc aussi a un visiteur sans compte. Ici, chaque morceau n'est demande que
// lorsqu'il est affiche, donc seulement en session complete.
// Sans `loading` : aucune attente visible, et les redirections des gardes
// restent de vraies redirections. Ne jamais ajouter d'import direct ici.
// Controle : scripts/test-connexion-sans-texte-interne.mts.
import dynamic from "next/dynamic";

export const AdminNavProvider = dynamic(() => import("@/components/admin/AdminNavProvider").then((m) => m.AdminNavProvider));
export const AdminSidebar = dynamic(() => import("@/components/admin/AdminSidebar").then((m) => m.AdminSidebar));
export const AdminMobileHeader = dynamic(() => import("@/components/admin/AdminMobileNav").then((m) => m.AdminMobileHeader));
// Nouvel admin (janv. 2027) : demande seulement si son cookie est pose.
export const CoqueA27 = dynamic(() => import("@/components/admin/a27/CoqueA27").then((m) => m.CoqueA27));
export const AdminMobileNav =dynamic(() => import("@/components/admin/AdminMobileNav").then((m) => m.AdminMobileNav));
