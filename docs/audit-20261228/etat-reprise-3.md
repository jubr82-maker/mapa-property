# Reprise 3 : off-market, formulaires de l'admin, pastilles

| Défaut | État | Preuve |
|---|---|---|
| IA N1, fiche off-market, second enregistrement | CORRIGÉ | `components/admin/OffmarketForm.tsx` : envoi par onSubmit, et le menu du statut suit la fiche en base (le seul onSubmit laissait un trou : fiche retirée ailleurs, puis deux enregistrements ici). `scripts/test-audit-r3-offmarket.mts` : 5 échecs avant, 5 réussites après |

## Refus et écarts

- Aucun refus.
