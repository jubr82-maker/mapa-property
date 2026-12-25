# Projet de mise à jour de la page confidentialité

**PROJET, rien n'est publié.** La page actuelle (`lib/legal/rgpd.ts`) n'est pas modifiée. L'anglais et l'allemand suivront après validation.

## 1. Responsable de traitement

> Le responsable du traitement est MAPA Synergy Sàrl, qui exploite la marque MAPA Property, représentée par son gérant.

## 2. Données collectées, à ajouter

> Pour une estimation : l'adresse du bien, votre délai de vente et, si vous le souhaitez, le prix et l'année d'achat. Pour une recherche : le type de bien, les communes, le budget, le nombre de chambres et le délai.

## 3. Finalités, à corriger

La page fonde la mesure d'audience sur l'intérêt légitime, alors que le site ne mesure qu'après acceptation (VÉRIFIÉ : `lib/tracking/track.ts`, `hasStatsConsent`). Texte proposé :

> Mesure d'audience, y compris les étapes de l'estimation : seulement si vous acceptez les statistiques (base légale : consentement).
>
> Relances après une estimation ou une recherche : seulement avec votre accord, que vous pouvez retirer à tout moment.

## 5. Destinataires, texte proposé pour l'IA

> Anthropic (modèle Claude, États-Unis) : réponses de l'assistante Eléna, recherche en texte libre, lecture et traduction d'annonces. Avant l'envoi, les coordonnées, les adresses, les numéros et les mots inconnus du site sont retirés automatiquement des messages des visiteurs. En cas de doute, le message n'est pas envoyé. Ce nettoyage réduit le risque sans pouvoir le supprimer : n'écrivez pas de données personnelles dans l'assistante.

## Nouveau : espace vendeur

> Le vendeur sous mandat peut suivre son bien par un lien personnel, à durée limitée et révocable. Les avis des visiteurs y figurent sans leur identité, après relecture. Cette page n'est jamais mesurée, même si vous avez accepté les statistiques.

## Droits, à vérifier

Le droit de réclamation auprès de la CNPD figure déjà dans la page (VÉRIFIÉ : `lib/legal/rgpd.ts:127`). La demande systématique d'une copie de pièce d'identité est à revoir avec l'avocat.
