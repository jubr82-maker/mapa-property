// Service worker des notifications de l'admin (25 dec. 2026). Il affiche le
// texte fixe recu et ouvre la page au toucher ; il n'intercepte aucune page et
// n'enregistre rien. Adresse avec un point : hors du proxy, servie sans
// session (elle ne contient aucune donnee). La page ouverte demande, elle,
// une connexion complete.
const CODE = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
const LIEN = /^\\/admin(\\/[a-z0-9-]+)*$/;
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = {}; }
  const lien = LIEN.test(d.lien || "") ? d.lien : "/admin/alertes-securite";
  e.waitUntil((async () => {
    const anciennes = await self.registration.getNotifications().catch(() => []);
    anciennes.filter((n) => n.data && n.data.lien === lien).forEach((n) => n.close());
    await self.registration.showNotification(String(d.titre || "MAPA Property"), { body: String(d.texte || ""), icon: "/icons/icon-192.png", data: { lien } });
  })());
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const lien = (e.notification.data && e.notification.data.lien) || "/admin/alertes-securite";
  e.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const page = pages.find((p) => new URL(p.url).pathname.startsWith("/admin"));
    if (page) {
      await page.focus();
      try { await page.navigate(lien); return; } catch { /* page non controlee : nouvelle fenetre */ }
    }
    await self.clients.openWindow(lien);
  })());
});
`;

export const dynamic = "force-static";

export function GET() {
  return new Response(CODE, {
    headers: {
      "content-type": "text/javascript; charset=utf-8",
      "service-worker-allowed": "/admin",
      "cache-control": "no-cache",
      "x-robots-tag": "noindex, nofollow, noarchive",
    },
  });
}
