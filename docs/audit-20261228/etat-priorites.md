# Vague 2, cinq défauts demandés en priorité : état des corrections

Ordre demandé par Julien : IA80, IA81, IA30, IA64, A44. Un commit par défaut, avec son contrôle.

| Défaut | État | Preuve |
|---|---|---|
| IA80 : fiche recherche ouverte vide après une lecture en panne, puis enregistrée par-dessus les vraies données | CORRIGÉ | `scripts/test-audit-p1-recherche-vide.mts` : 8 échecs sur 12 avant, 12 réussis après |

## IA80 : ce qui change

- Écran : si la recherche, sa partie privée ou le mandat de départ ne se lit pas, aucun formulaire ne s'ouvre. Un message le dit.
- Serveur : la fiche renvoie la preuve de ce qu'elle a lu. Sans preuve, avec une lecture en panne ou si les données ont changé depuis, rien n'est écrit.
- Deux fiches ouvertes en même temps : la seconde est refusée, elle n'écrase plus la première.
- `scripts/test-audit-1-mandats.mts` mis à jour, plus strict : il vérifie aussi le refus sans preuve.

### Autres formulaires de l'admin avec le même piège (non corrigés ici, vague 3)

| Écran | Piège | Données perdues en enregistrant |
|---|---|---|
| `app/admin/ventes-realisees/[id]/edit/page.tsx:35-36` (IA90) | toute erreur de la première lecture fait relire sans la commission | la commission de la vente |
| `app/admin/settings/modeles/page.tsx` et `lib/listing/model-server.ts:49-57` (I133) | lecture en panne : les modèles d'origine s'affichent | les modèles réglés par Julien |
| `lib/admin/menu-prefs.ts:23-27` (I204) | lecture en panne : menu d'origine, dit disponible | la disposition du menu |
| `lib/crm/fiche.ts:250-258` (I177) | fiche illisible (JSON) : fiche vide | le détail de la fiche contact |
| `app/admin/conformite/reglages/_components/lecture.ts:12-15` | erreur de lecture confondue avec « aucun réglage » (à confirmer à l'écran) | les réglages de conformité |

Sans perte de données, mais écran trompeur : photos d'un bien (`app/admin/properties/[id]/page.tsx:114-118`, IA71), questions d'un article (`app/admin/blog/[id]/edit`).

Vérifiés, le formulaire reste fermé en cas de panne : rémunération, réglages des prix, pages de villes, fin d'article standard, fiche contact, avis, questions fréquentes, mandats, off-market, bien.
