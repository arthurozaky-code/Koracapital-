# KoraCapital — Plateforme d'Investissement & Gestion de Portefeuille CEMAC

Plateforme web d'investissement dédiée aux pays d'Afrique Centrale francophone (zone FCFA / XAF), combinant une page d'accueil et d'inscription institutionnelle à thème sombre avec un tableau de bord analytique clair en temps réel, des produits à rendement journalier automatique (3 500 à 50 000 FCFA), un parrainage sur 3 niveaux et des opérations Mobile Money automatisées.

---

## Revue Utilisateur & Décisions Critiques

> [!IMPORTANT]
> Les choix validés lors de la phase de clarification guident l'ensemble de l'architecture ci-dessous. Une confirmation technique importante concerne l'activation de Firebase et le fonctionnement des paiements mobiles locaux.

- **Direction visuelle confirmée** : Architecture mixte associant une **page d'accueil et un tunnel d'inscription sombres** (ardoise profonde et or institutionnel) à un **tableau de bord clair haute lisibilité** (toile neutre, cartes blanches à bordures fines et chiffres tabulaires).
- **Grille tarifaire et durées confirmées** : 6 paliers d'investissement de **3 500 FCFA à 50 000 FCFA** avec **durées variables de 45 à 90 jours**, tout en conservant le palier d'entrée à **3 500 FCFA générant 150 FCFA/jour sur 60 jours**.
- **Parrainage sur 3 niveaux confirmé** : Commissions automatiques de **10 % (Niveau 1)**, **5 % (Niveau 2)** et **2 % (Niveau 3)** créditées lors de l'activation d'un produit par un filleul.
- **Comptes & persistance confirmés** : Authentification Google via **Firebase Authentication** complétée par un **profil Mobile Money CEMAC** stocké dans **Cloud Firestore**.
- **Traitement Mobile Money & Gains journaliers** : Les dépôts, retraits (avec retenue transparente de **15 %**) et versements quotidiens sont exécutés de façon automatisée et instantanée au sein de la plateforme (simulation transactionnelle atomique sans passerelle télécom externe réelle, prête à être raccordée à un agrégateur agréé). Lors de l'implémentation, l'étape de provisionnement Firebase demandera votre validation de projet dans l'interface dédiée.

---

## 1. Vue d'ensemble & Concept Principal

- **Ce que fait l'application** :
  - Présente la proposition de valeur, le simulateur de rendement, la grille complète des produits (3 500 à 50 000 FCFA) et les garanties Mobile Money CEMAC sur une page d'accueil professionnelle.
  - Permet l'inscription et la connexion sécurisée via Google, suivies d'une étape d'activation du profil investisseur (sélection du pays d'Afrique Centrale, indicatif téléphonique, opérateur Mobile Money favori et code parrain optionnel).
  - Offre un tableau de bord interactif affichant en temps réel le solde disponible, le capital actif, les gains cumulés, la répartition du portefeuille en pourcentage et des graphiques d'évolution financière.
  - Automatise le calcul et le crédit des rendements journaliers échus, l'acquisition de nouveaux packs, les dépôts/retraits Mobile Money (Orange Money, MTN Mobile Money, Airtel Money, Moov Money avec commission de 15 % sur retrait), le suivi du réseau de parrainage sur 3 niveaux et un centre de support client réactif par tickets.
- **Public cible** : Investisseurs particuliers et partenaires apporteurs d'affaires résidant dans les 6 pays francophones de la zone CEMAC (Cameroun, Gabon, République du Congo, Tchad, République Centrafricaine, Guinée Équatoriale).
- **Valeur clé** : Transparence mathématique immédiate sur les gains quotidiens en FCFA, fluidité d'utilisation sur mobile comme sur ordinateur, et traçabilité complète de chaque mouvement financier.

---

## 2. Expérience Utilisateur & Design Visuel

### Parcours Utilisateur Clés

1. **Découverte & Conversion (Accueil Sombre)** :
   - Le visiteur arrive sur une page éditoriale sombre mettant en scène l'architecture financière régionale, un calculateur interactif de rendement FCFA, la matrice des 6 paliers (de 3 500 à 50 000 FCFA) et les opérateurs Mobile Money pris en charge par pays CEMAC.
   - Le bouton d'action principal ouvre la vue d'inscription/connexion (connexion Google + saisie optionnelle d'un code de parrainage).
2. **Activation du Profil Investisseur (Onboarding)** :
   - À la première connexion, l'utilisateur complète son profil : Nom complet, Pays CEMAC (Cameroun +237, Gabon +241, Congo +242, Tchad +235, RCA +236, Guinée Équatoriale +240), Opérateur principal (Orange, MTN, Airtel ou Moov) et Numéro Mobile Money.
   - Si un code parrain est saisi, la chaîne de parrainage N1 / N2 / N3 est rattachée automatiquement.
3. **Pilotage du Portefeuille (Tableau de Bord Clair)** :
   - **Vue Vue d'ensemble** : 4 indicateurs clés en haut de grille (Solde disponible, Capital investi actif, Gains journaliers du jour, Commissions parrainage), graphique d'évolution des revenus sur 7/30/90 jours, et graphique de répartition des actifs en pourcentage par palier.
   - **Vue Produits & Souscription** : Catalogue des 6 packs (3 500 à 50 000 FCFA) avec simulateur avant achat, jauge de progression des contrats actifs (jours écoulés / durée totale 45–90 jours) et souscription en 1 clic depuis le solde ou via dépôt direct.
   - **Vue Dépôts & Retraits Mobile Money** : Dépôt instantané par sélection d'opérateur CEMAC et montant (minimum 3 500 FCFA) ; retrait instantané avec calcul en direct de la commission de 15 % et du montant net versé.
   - **Vue Parrainage 3 Niveaux** : Code et lien personnel copiables, synthèse des gains par palier (10 % / 5 % / 2 %) et tableau détaillé des filleuls actifs par niveau.
   - **Vue Historique & Support** : Registre filtrable des transactions (type, référence, montant brut/frais/net, date) et messagerie de support client réactive avec création de tickets et suivi de statut.

### Identité Visuelle & Thème

- **Direction esthétique** : Dualité maîtrisée entre **autorité institutionnelle sombre** (accueil et inscription) et **clarté analytique bancaire** (tableau de bord).
- **Palette & Règle 60-30-10** :
  - *Accueil sombre* : 60 % toile obsidienne (`#090D16`), 30 % surfaces ardoise structurées (`#111827`) avec bordures fines (`rgba(255,255,255,0.08)`), 10 % accent or/ambre sobre (`#D97706` / `#F59E0B`) et vert émeraude (`#10B981`) réservé aux rendements positifs.
  - *Tableau de bord clair* : 60 % toile neutre froide (`#F8FAFC`), 30 % cartes blanches (`#FFFFFF`) à élévation unique (`1px solid #E2E8F0`, sans cartes imbriquées), 10 % accent bleu nuit / ardoise profonde (`#0F172A`) et or institutionnel (`#B45309`) pour les actions principales, avec vert (`#16A34A`), ambre (`#D97706`) et rouge (`#DC2626`) accompagnés d'un libellé textuel explicite pour chaque état.
- **Typographie & Hiérarchie** :
  - Titres & navigation : `Plus Jakarta Sans` (suivi serré `tracking-tight`, `text-wrap: balance` pour éviter les mots orphelins).
  - Corps de texte & tableaux : `DM Sans` (15–16 px éditorial, 13–14 px dans les grilles de données).
  - Montants FCFA, pourcentages et références : `JetBrains Mono` avec `font-variant-numeric: tabular-nums` pour un alignement vertical rigoureux des chiffres.
- **Discipline d'interface & Barre supérieure** :
  - Barre de navigation de la page d'accueil strictement structurée en 3 zones (`Nom de marque sur une ligne` — `4 liens texte concis` — `1 bouton d'action principal`), sans pastilles décoratives, sans barres de statut fictives et sans bordures gauches épaisses.
  - Métadonnées rendues en texte épuré avec séparateurs typographiques (`·`).
  - Tableau de bord organisé avec barre latérale fixe (256 px sur ordinateur, tiroir/barre compacte sur mobile) et fil d'Ariane contextuel.
- **Actifs visuels générés** :
  - Illustration panoramique d'architecture financière moderne d'Afrique Centrale (16:9) pour la section d'accueil.
  - Visuel abstrait de flux financiers / lingots géométriques sobres (4:3) pour la section méthode et sécurité.

### Retour Interactif & États

- Micro-interactions réactives sous 200 ms (`transform` et `opacity` uniquement).
- États complets sur chaque vue du tableau de bord : squelettes de chargement alignés sur les tableaux, états vides incitatifs (ex. « Aucun contrat actif » avec accès direct au catalogue), validations de formulaires en direct et notifications discrètes de confirmation pour chaque dépôt, retrait, souscription ou envoi de ticket.

---

## 3. Décisions Produit & Compromis

- **Grille des 6 paliers (3 500 FCFA à 50 000 FCFA, durées 45 à 90 jours)** :
  - *Approche choisie* :
    1. **Starter** : 3 500 FCFA → **150 FCFA / jour** (4,29 %/j) pendant **60 jours** (Total : 9 000 FCFA)
    2. **Essor** : 7 500 FCFA → **375 FCFA / jour** (5,00 %/j) pendant **45 jours** (Total : 16 875 FCFA)
    3. **Horizon** : 15 000 FCFA → **750 FCFA / jour** (5,00 %/j) pendant **60 jours** (Total : 45 000 FCFA)
    4. **Élite** : 25 000 FCFA → **1 300 FCFA / jour** (5,20 %/j) pendant **75 jours** (Total : 97 500 FCFA)
    5. **Prestige** : 35 000 FCFA → **1 925 FCFA / jour** (5,50 %/j) pendant **75 jours** (Total : 144 375 FCFA)
    6. **Souverain** : 50 000 FCFA → **3 000 FCFA / jour** (6,00 %/j) pendant **90 jours** (Total : 270 000 FCFA)
  - *Pourquoi* : Respecte strictement l'exemple de 3 500 FCFA = 150 FCFA/jour sur 60 jours tout en intégrant la plage variable demandée de 45 à 90 jours selon les paliers.
- **Calcul automatique des gains journaliers sans serveur Cron externe** :
  - *Approche choisie* : Chaque contrat enregistre `lastClaimedAt` et `daysCredited`. À l'ouverture du tableau de bord (et via un bouton d'actualisation temps réel / synchronisation automatique de session), une transaction atomique Firestore calcule les cycles de 24 h écoulés non encore crédités, met à jour le solde disponible et crée les entrées correspondantes dans l'historique des transactions. En complément, l'utilisateur peut suivre en direct le compte à rebours jusqu'au prochain versement journalier.
  - *Pourquoi* : Offre une automatisation fiable côté client + base de données sans nécessiter de fonctions cloud payantes ni de polling coûteux.
- **Authentification Google + Profil Mobile Money CEMAC** :
  - *Approche choisie* : Connexion via `signInWithPopup` Google (standard sécurisé provisionné par Firebase) puis formulaire obligatoire de profil Mobile Money (Pays CEMAC, indicatif, opérateur, téléphone, code parrain).
  - *Pourquoi* : Évite l'exposition de mots de passe et garantit l'unicité vérifiée des comptes (`email_verified == true`) tout en collectant les coordonnées Mobile Money indispensables aux opérations FCFA.
- **Opérateurs Mobile Money par pays & Commission de retrait de 15 %** :
  - *Approche choisie* : Les 4 opérateurs (Orange Money, MTN Mobile Money, Airtel Money, Moov Money) sont disponibles avec indication des réseaux actifs selon le pays CEMAC sélectionné et validation du format de numéro local. Tout retrait calcule en temps réel `Frais = 15 %` et `Net versé = 85 %` avant exécution instantanée par batch Firestore.
  - *Alternatives écartées* : L'appel direct aux API opérateurs (MTN MoMo / Orange API) qui exige des clés marchandes agréées par chaque banque centrale/télécom ; le moteur transactionnel est isolé pour un branchement ultérieur facile.

---

## 4. Architecture Technique & Stratégie de Données

### Schéma d'Architecture & Flux

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    INTERFACE UTILISATEUR (React + Vite)                 │
├───────────────────────────────────┬─────────────────────────────────────┤
│   ESPACE PUBLIC (Thème Sombre)    │   ESPACE MEMBRE (Thème Clair)       │
│  ┌─────────────────────────────┐  │  ┌───────────────────────────────┐  │
│  │ Page d'Accueil Institution. │  │  │ Tableau de Bord Temps Réel    │  │
│  │ · Simulateur FCFA           │  │  │ · KPIs & Répartition Actifs % │  │
│  │ · Grille 3 500–50 000 FCFA  │  │  │ · Graphiques Financiers SVG   │  │
│  │ · Couverture CEMAC & MoMo   │  │  └──────────────┬────────────────┘  │
│  └──────────────┬──────────────┘  │                 │                   │
│                 ▼                 │  ┌──────────────▼────────────────┐  │
│  ┌─────────────────────────────┐  │  │ Modules Opérationnels         │  │
│  │ Connexion Google + Onboarding│  │  │ · Souscription Paliers        │  │
│  │ · Pays CEMAC & N° Mobile    │  │  │ · Dépôts / Retraits (-15%)    │  │
│  │ · Rattachement Parrain N1-3 │  │  │ · Parrainage 3 Niveaux        │  │
│  └──────────────┬──────────────┘  │  │ · Historique & Support Tickets│  │
└─────────────────┼─────────────────┴──┴──────────────┬────────────────┘  │
                  │                                    │                   │
                  ▼                                    ▼                   │
┌─────────────────────────────────────────────────────────────────────────┐
│             COUCHE SERVICE & MOTEUR FINANCIER ATOMIQUE                  │
│  · Synchronisation auto des gains journaliers (calcul delta horaire)    │
│  · Transactions & WriteBatch Firestore (solde + contrat + journal)      │
│  · Résolution chaîne parrainage N1 (10%), N2 (5%), N3 (2%)              │
└─────────────────────────────────────┬───────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                 FIREBASE AUTHENTICATION & CLOUD FIRESTORE               │
│  · Auth Google (signInWithPopup) + Gate de session vérifiée             │
│  · Collections sécurisées par règles Zero-Trust (firestore.rules)       │
└─────────────────────────────────────────────────────────────────────────┘
```

### Modèle de Données & Relations (Firestore)

- **`users/{uid}`** : Profil investisseur et portefeuille principal (`uid`, `displayName`, `email`, `countryCode` parmi CM/GA/CG/TD/CF/GQ, `phoneNumber`, `preferredOperator`, `referralCode`, `referredByUid`, `referredByCode`, `balance`, `totalInvested`, `totalEarned`, `totalReferralEarned`, `totalDeposited`, `totalWithdrawn`, `createdAt`, `updatedAt`).
- **`referralDirectory/{referralCode}`** : Annuaire léger associant un code de parrainage unique à son `ownerUid` et nom d'affichage afin de résoudre le parrain N1/N2/N3 sans exposer les données personnelles des autres utilisateurs.
- **`investments/{investmentId}`** : Contrats d'investissement actifs et terminés (`userId`, `planId`, `planName`, `amount`, `dailyGain`, `durationDays`, `daysCredited`, `totalReturnExpected`, `status` (`active` | `completed`), `startedAt`, `lastCreditedAt`, `nextCreditAt`).
- **`transactions/{transactionId}`** : Journal complet et immuable des opérations (`userId`, `type` (`deposit` | `withdrawal` | `daily_gain` | `investment` | `referral_bonus`), `amountGross`, `feeAmount`, `amountNet`, `operator`, `phoneNumber`, `reference`, `status` (`completed` | `pending`), `description`, `relatedLevel`, `createdAt`).
- **`referrals/{referralRecordId}`** : Suivi des filleuls et commissions perçues (`sponsorUid`, `referredUid`, `referredName`, `level` (`1` | `2` | `3`), `ratePercent`, `totalBonusGenerated`, `isActiveInvestor`, `createdAt`, `updatedAt`).
- **`supportTickets/{ticketId}`** : Demandes d'assistance utilisateur (`userId`, `userName`, `countryCode`, `subject`, `category`, `message`, `status` (`open` | `answered` | `closed`), `replyText`, `createdAt`, `updatedAt`).

### Mapping Interactif & Sécurité

- **Validation & Règles Firestore** : Création d'un schéma strict (`firebase-blueprint.json`) et déploiement de règles de sécurité durcies (`firestore.rules`) garantissant que chaque utilisateur lit et modifie uniquement ses propres ressources financières (sauf l'écriture contrôlée des commissions de parrainage dans la collection `referrals` lors d'un achat via code valide et le crédit sécurisé dans un registre dédié ou transaction contrôlée).
- **Important sur la sécurité des bonus multi-niveaux** : Pour préserver l'isolation stricte des comptes dans Firestore (aucun utilisateur ne doit pouvoir modifier arbitrairement le solde d'un tiers côté client), les commissions générées par les filleuls (N1/N2/N3) seront enregistrées comme bonus attribués dans `referralBonuses` (lisibles et réclamables en 1 clic ou crédités automatiquement à l'ouverture de session du parrain sur son propre document `users/{sponsorUid}`), assurant ainsi une sécurité irréprochable contre toute manipulation inter-comptes.
- **Graphiques financiers interactifs** : Composants SVG sur mesure et réactifs (graphique en aire lissée de la progression des gains quotidiens avec info-bulles au survol, et anneau de répartition des actifs par palier en pourcentage avec légende interactive).
- **Support client réactif** : Formulaire de soumission de ticket par catégorie (Dépôt Mobile Money, Retrait, Gains journaliers, Parrainage) avec réponse contextuelle automatisée immédiate et suivi historique des échanges.
