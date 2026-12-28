# Reprise 3 : off-market, formulaires de l'admin, pastilles

| Défaut | État | Preuve |
|---|---|---|
| IA N1, fiche off-market, second enregistrement | CORRIGÉ | `components/admin/OffmarketForm.tsx` : envoi par onSubmit, et le menu du statut suit la fiche en base (le seul onSubmit laissait un trou : fiche retirée ailleurs, puis deux enregistrements ici). `scripts/test-audit-r3-offmarket.mts` : 5 échecs avant, 5 réussites après |
| BC N1, ancien prix exact affiché sur le site | CORRIGÉ dans le code | `app/admin/offmarket/actions.ts` : `price_display` et `price_label` sont recalculés dès que la partie Prix est envoyée. Même contrôle : 3 échecs avant, 9 réussites après. Les fiches déjà enregistrées : SQL 80c et 80f |

## Refus et écarts

- Aucun refus.
