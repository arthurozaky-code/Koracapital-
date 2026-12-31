# Documentation complète de la plateforme — KoraCapital

> **Version du document** : 30 décembre 2026  
> **Nom du projet** : **KoraCapital**  
> **Description officielle** : Plateforme d'investissement et de gestion de portefeuille CEMAC avec rendements journaliers automatiques en FCFA, Mobile Money et parrainage sur 3 niveaux.  
> **Devise de référence** : FCFA (`XAF`), avec affichage multi-devises optionnel (`XOF`, `EUR`, `USD`, `GBP`, `CAD`, `NGN`, `MAD`, `ZAR`, `CHF`, `AED`, `BRL`, `CNY`).

---

## 1. Vue d'ensemble & Architecture technique

### 1.1 Stack technologique
| Couche | Technologies |
| :--- | :--- |
| **Frontend** | React `19.0.1`, TypeScript (`~7.0.2`), Vite `8.3.0`, Tailwind CSS `4.3.3`, `lucide-react` |
| **PWA** | `vite-plugin-pwa` `2.0.0` (installable, icône et manifeste) |
| **Backend / API** | Express `4.21.2` exécuté via `tsx server.ts` (port `3000`, `vite.middlewares` monté en dev) |
| **Base de données & Auth** | Firebase Firestore Enterprise (`firebase` `13.5.1`) + Firebase Auth (Google) + `firebase-admin` `14.7.0` côté serveur |
| **IA côté serveur** | `@google/genai` `2.4.0` (assistant, analyse trading, actualités, audit de preuves & rapports RH) |
| **Qualité & Sécurité** | ESLint `10.17.0` + `@firebase/eslint-plugin-security-rules`, `tsc --noEmit`, suite native `tsx --test tests/*.test.ts` |
| **Déploiement** | Node `>= 20`, configuration `render.yaml` + guide `DEPLOY_RENDER.md` |

### 1.2 Identifiants d'environnement
- **Projet Firebase** : `plexiform-ascent-b53bd` *(Starter Tier hébergé par AI Studio — Option 1 choisie : SDK client + `firestore.rules`)*
- **Base Firestore nommée** : `ai-studio-a367fc9a-d46a-4228-83f8-2c8227798a41`
- **Mode serveur actuel** : vérification des jetons `verifyIdToken()` uniquement (aucun IAM requis). Les appels Admin SDK Firestore/Auth sont désactivés tant que le projet reste en Starter Tier.
- **Email fondateur admin** : `zakylarson6@gmail.com` *(vérifié dans `firestore.rules` et côté serveur)*

---

## 2. Arborescence réelle du projet

```text
/
├── server.ts                          # Serveur Express principal (3 102 lignes, 37+ routes API, sécurité HTTP, Vite dev middleware)
├── server/                            # Modules métier backend isolés (6 fichiers)
│   ├── adminClaims.ts                 # Gestion Custom Claims admin: true + helper IAM
│   ├── financialActions.ts            # Catalogue live, souscription, sync gains 24h, retraits atomiques
│   ├── rateLimiter.ts                 # Limiteur de débit par fenêtre glissante borné en mémoire
│   ├── saspayClient.ts                # Client serveur API SasPay (signature webhook, endpoints SoftPay/Checkout/Payout)
│   ├── saspayStore.ts                 # Persistance serveur idempotente SasPay (Firestore + cache L1 + memory_fallback)
│   └── tradingActions.ts              # Ouverture/clôture d'ordres trading 70/30 sur cotations serveur
├── src/
│   ├── firebase.ts                    # Initialisation Firebase (app, db, auth, error handler structuré)
│   ├── constants/
│   │   ├── koraData.ts                # Constantes financières, opérateurs CEMAC, 6 formules officielles
│   │   └── globalCountries.ts         # Référentiel pays ISO / éligibilité internationale
│   ├── hooks/
│   │   └── useProductCatalog.ts       # Hook React partagé branché sur le catalogue dynamique Firestore
│   ├── utils/
│   │   ├── authRoles.ts               # Helpers de rôles côté client
│   │   ├── cemacSchedule.ts           # Fuseau WAT (UTC+1), fenêtres retraits lun–ven, jours fériés & Pâques
│   │   ├── cryptoRandom.ts            # Générateurs cryptographiques sécurisés (remplace Math.random)
│   │   └── tradingMath.ts             # Calculs purs 70/30, SMA, EMA, Bollinger, RSI, sentiment
│   ├── services/                      # 14 services + adapters/
│   │   ├── adminService.ts
│   │   ├── antiCheatService.ts
│   │   ├── communityService.ts
│   │   ├── employeeOpsService.ts
│   │   ├── employeeService.ts
│   │   ├── koraService.ts
│   │   ├── ledgerReconciliation.ts
│   │   ├── marketService.ts
│   │   ├── newsService.ts
│   │   ├── platformOpsService.ts
│   │   ├── productCatalogService.ts
│   │   ├── proofStorageService.ts
│   │   ├── saspayService.ts
│   │   └── tradingService.ts
│   └── components/
│       ├── LandingPage.tsx, AuthOnboardingModal.tsx, Dashboard4K.tsx, Charts4K.tsx,
│       │   ErrorBoundary.tsx, KoraLogo.tsx, LandingVisuals.tsx, LegalDocsModal.tsx,
│       │   PWAInstallButton.tsx, ProductImage.tsx
│       ├── dashboard/ (19 modules)    # Overview, Investments, Wallet, SasPayDepositPanel, Trading,
│       │                              # LiveMarket, News, AssistantAI, Community, ReferralsHistory,
│       │                              # Ambassador, EmployeeWorkspace, EmployeeDailyOpsPanel,
│       │                              # Documents, MobileApp, Security, KoraBannerCarousel, Header, Sidebar
│       └── admin/ (7 modules)         # AdminDashboard, AdminProductsSection, AdminSasPaySection,
│                                      # AdminHrGroupsSection, AdminEmployeeReportsSection,
│                                      # AdminTradingNewsSection, AdminVisitorsHolidaysSection
├── scripts/
│   ├── check-saspay.ts                # Diagnostic CLI SasPay (`npm run saspay:check`)
│   └── set-admin-claim.ts             # Attribution/révocation CLI Custom Claim `admin: true`
├── tests/ (6 suites, 30/30 tests OK)
│   ├── financial.test.ts
│   ├── financial-actions.test.ts
│   ├── lots-10-12-and-products.test.ts
│   ├── saspay-store.test.ts
│   ├── trading-actions.test.ts
│   └── trading-and-schedule.test.ts
├── firestore.rules                    # 43 collections nommées + filet global deny-all
├── firestore.indexes.json             # Index composites Firestore
├── firebase-blueprint.json            # Schéma de données documentaire
├── security_spec.md                   # Spécification de sécurité initiale
└── DEPLOY_RENDER.md / render.yaml     # Déploiement production Render
```

---

## 3. Fonctionnalités principales de la plateforme

### 3.1 Modèle financier à double portefeuille
- **Portefeuille Dépôt (`depositBalance`)** : alimenté par les dépôts vérifiés (Mobile Money / manuel / passerelle serveur) + bonus de bienvenue (`+500 FCFA` verrouillé sur le 1er dépôt ≥ `3 500 FCFA`). **Utilisé exclusivement pour souscrire aux formules d'investissement.**
- **Portefeuille Retrait (`withdrawBalance` / `balance`)** : reçoit les gains quotidiens, primes de parrainage et salaires d'équipe. **Ne peut pas être réinvesti.**
- **Règles de retrait** :
  - Minimum retrait encadré (`2 000 FCFA`), frais transparents fixes de **15 %** (`amountNet = amountGross - feeAmount`).
  - Fenêtre opérationnelle strictement **lundi–vendredi, 08:00–18:59 WAT (UTC+1)**.
  - Fermeture automatique les week-ends, jours fériés officiels CEMAC/pays, fêtes mobiles (Pâques) et jours fériés personnalisés gérés par l'admin (`platformHolidays`).
- **Réconciliation comptable** (`ledgerReconciliation.ts`) : recalcul et contrôle d'écart entre transactions confirmées et soldes affichés.

### 3.2 Les 6 formules officielles intégrées (+ catalogue dynamique Admin)
| ID | Nom | Secteur | Capital (FCFA) | Gain / jour | Durée | Total brut (FCFA) | Taux / jour |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| `starter` | Starter Solaire | Énergie Solaire & Micro-réseaux | 3 500 | +50 | 90 j | 4 500 | 1,43 % |
| `essor` | Essor Agro-Cacao | Agro-industrie & Négoce Cacao | 7 500 | +120 | 100 j | 12 000 | 1,60 % |
| `horizon` | Horizon Portuaire | Logistique & Corridors Portuaires | 15 000 | +260 | 100 j | 26 000 | 1,73 % |
| `elite` | Élite Fibre Optique | Télécoms & Datacenters CEMAC | 25 000 | +475 | 100 j | 47 500 | 1,90 % |
| `prestige` | Prestige Réserve Or | Métaux Précieux & Trésorerie | 35 000 | +720 | 100 j | 72 000 | 2,06 % |
| `souverain` | Souverain Immobilier | Infrastructure & Immobilier Institutionnel | 50 000 | +1 100 | 100 j | 110 000 | 2,20 % |

- **Catalogue dynamique (`investmentProducts`)** :
  - L'admin peut **créer**, **modifier**, **masquer/activer** et **supprimer** (produits personnalisés uniquement) des formules depuis l'onglet **`Catalogue Produits`**.
  - **Garde-fous de solvabilité côté UI, serveur et `firestore.rules`** :
    - `amount` ∈ `[1 000 ; 10 000 000]` FCFA
    - `dailyGain` ∈ `[10 ; 1 000 000]` FCFA
    - `durationDays` ∈ `[30 ; 365]` jours
    - `totalReturn == dailyGain * durationDays`
    - `amount < totalReturn <= amount * 4`
  - **Synchronisation en direct** : `useProductCatalog()` alimente la page d'accueil, le simulateur, la section Investissements, le sélecteur Portefeuille, l'aperçu, le graphique de répartition (`Charts4K.tsx`), `GET /api/products` et les vérifications de souscription client/serveur/règles Firestore.
  - Limite métier : **1 souscription par palier** (verrou déterministe `${uid}_${planId}`).

### 3.3 Module Trading (partage 70 / 30) & Marchés en direct
- Portefeuille trading isolé (`tradingWallets`), dépôts (`tradingDeposits`) et retraits (`tradingWithdrawals`) dédiés.
- **Partage exact 70 % membre / 30 % plateforme** uniquement sur les **gains positifs** (0 % de frais plateforme en cas de perte ; perte strictement plafonnée à `stakeFcfa`).
- Indicateurs techniques purs (`src/utils/tradingMath.ts`) : **SMA**, **EMA**, **Bollinger**, **RSI** et **sentiment**.
- Analyse IA assistée (`POST /api/trading/ai-analyze`), journal des frais (`tradingFeeLedger`) et sessions IA (`tradingAiSessions`).
- Exécution serveur disponible (`POST /api/trading/orders/open` et `/close`) basée sur cotations backend autoritaires.

### 3.4 Paiements Mobiles & Intégration SasPay (côté serveur uniquement)
- Support des opérateurs **Orange Money**, **MTN MoMo**, **Airtel Money** et **Moov Money** avec repli dépôt manuel vérifié.
- Clé API (`SASPAY_API_KEY`) et secret webhook (`SASPAY_WEBHOOK_SECRET`) strictement isolés côté serveur.
- Idempotence des webhooks, suivi de statuts vérifiés et contrôle de propriété ressource via `server/saspayStore.ts` (collections Firestore deny-all + cache borné L1 + mode résilient `memory_fallback`).
- Aucune mention de SasPay dans les textes visibles par les membres finaux.

### 3.5 Parrainage, Ambassadeurs & Système RH / Employés
- **Parrainage sur 3 niveaux** (`referralDirectory`, `referrals`, `referralMilestones`) avec code unique cryptographique et prime par filleul investisseur.
- **Programme Ambassadeur** (salaire mensuel dédié, déblocage selon quota de filleuls investis).
- **Espace Employé** : contrats (`employeeContracts`), postes (`employeePositions`), groupes (`staffGroups`), fiches de paie (`staffPayroll` : `30 000`, `60 000`, `100 000`, `150 000` FCFA), présence (`employeeAttendance`), fenêtre de shift **07:00–19:00 WAT**, rapports quotidiens (`employeeDailyReports`), mesures disciplinaires (`employeeDisciplinaryRecords`), codes d'équipe signés HMAC (`EMPLOYEE_CODE_SECRET`) avec hachage/masquage.

### 3.6 Communauté, Support, Actualités IA & Administration
- **Communauté** : posts (`communityPosts`), preuves anonymisées (`communityProofs`) avec dédoublonnage SHA-256 (`communityProofHashes`), signalements (`communityReports`), upload Firebase Storage (`proofStorageService.ts`) avec repli automatique base64 compressé.
- **Support & Alertes** : tickets (`supportTickets`), alertes admin (`adminAlerts`), événements de sécurité (`securityEvents`), alertes visiteurs (`visitorAlerts`).
- **Actualités IA & Assistant** : génération et consultation des actualités (`GET /api/news/latest`, `POST /api/news/generate`), chat assistant (`POST /api/assistant/chat`), audit IA de preuves et de rapports employés.
- **Console d'administration** (`AdminDashboard.tsx`) : optimisée (rafraîchissement manuel ciblé + 3 files temps réel au lieu de 19 listeners permanents), onglets : aperçu, dépôts, SasPay, utilisateurs, rapports employés, RH/groupes, **Catalogue Produits**, trading/actualités, visiteurs/jours fériés.
- **Conformité & UX** : modale documents légaux (`LegalDocsModal.tsx`), masquage par défaut des emails/téléphones, lazy-loading (`React.lazy`), découpage des chunks Vite (`manualChunks`), images converties en **WebP** (`-88,2 %` de poids).

---

## 4. API Backend (`server.ts`)

| Domaine | Méthode & Route | Auth |
| :--- | :--- | :--- |
| **Santé & Référentiels** | `GET /api/health` · `GET /api/countries/eligible` · `GET /api/products` | Public |
| **Marchés & Cotations** | `GET /api/market/quotes` · `GET /api/market/candles` | Public |
| **Trading & IA** | `POST /api/trading/ai-analyze` · `POST /api/trading/orders/open` · `POST /api/trading/orders/close` | Firebase Auth |
| **Assistant & Audit IA** | `POST /api/assistant/chat` · `POST /api/assistant/audit-proof` · `POST /api/assistant/suggest-position-targets` | Firebase Auth |
| **Actualités IA** | `GET /api/news/latest` · `POST /api/news/generate` | Firebase Auth |
| **Opérations financières** | `POST /api/investments/subscribe` · `POST /api/investments/sync-gains` · `POST /api/withdrawals/request` | Firebase Auth |
| **SasPay Webhooks** | `GET /api/webhooks/saspay` · `POST /api/webhooks/saspay` | Signature HMAC |
| **SasPay Paiements** | `GET /api/saspay/config` · `GET /api/saspay/countries` · `GET /api/saspay/rates` · `POST /api/saspay/softpay` · `POST /api/saspay/payments/:paymentId/confirm-otp` · `POST /api/saspay/payments/:paymentId/retry` · `GET /api/saspay/payments/:paymentId/verify` | Firebase Auth |
| **SasPay Checkout & Payouts** | `POST /api/saspay/checkout-sessions` · `GET /api/saspay/checkout-sessions/:sessionId/status` · `POST /api/saspay/checkout-sessions/:sessionId/cancel` · `POST /api/saspay/payouts/initialize` · `GET /api/saspay/payouts/:payoutId/verify` · `GET /api/saspay/admin/diagnostics` | Firebase Auth (Admin pour diagnostics) |
| **Employés & Admin** | `POST /api/employee-code/hash` (public) · `POST /api/employee-code/issue` · `POST /api/admin/employee-code/audit` · `POST /api/admin/employee-report/audit` · `POST /api/admin/claims/bootstrap` *(503 sur Starter Tier)* · `GET /api/admin/documentation/download` | Firebase Auth / Admin |
| **Alertes d'inscription** | `POST /api/notifications/new-signup` (auth) · `GET /api/admin/alerts/status` · `POST /api/admin/push/subscribe` · `DELETE /api/admin/push/subscribe` · `POST /api/admin/push/test` | Firebase Auth / Admin |

---

## 5. Base de données Firestore (`43` collections + deny-all global)

- **Comptes & Finance** : `users`, `depositRequests`, `investments`, `transactions`, `platformHolidays`, `investmentProducts`
- **Parrainage** : `referralDirectory`, `referrals`, `referralMilestones`
- **Trading** : `tradingWallets`, `tradingDeposits`, `tradingWithdrawals`, `tradingOrders`, `tradingAiSessions`, `tradingFeeLedger`
- **SasPay client & serveur** : `saspayPayments`, `saspayPayouts`, `saspaySettings`, plus 3 collections **strictement serveur (deny-all)** : `saspayWebhookEvents`, `saspayPaymentStatuses`, `saspayResourceOwners`
- **RH & Équipe Employés** : `staffGroups`, `staffPayroll`, `employeePositions`, `employeeContracts`, `employeeMissionLogs`, `employeeInviteCodesPrivate`, `employeeInviteCodeChecks`, `employeeInviteCodeRouting`, `employeeOwnTeamCode`, `employeeCodeAttributions`, `employeeTeamMembers`, `employeeAttendance`, `employeeDailyReports`, `employeeDisciplinaryRecords`
- **Communauté, Support & Sécurité** : `communityProofs`, `publicVerifiedProofs` *(lecture publique anonymisée, zéro PII, écriture admin)*, `communityProofHashes`, `communityReports`, `communityPosts`, `supportTickets`, `adminAlerts`, `securityEvents`, `visitorAlerts`

---

## 6. Historique complet de l'évolution (de la création jusqu'ici)

| Étape | Réalisations clés |
| :--- | :--- |
| **Lots 1 à 3** | Index Firestore (`firestore.indexes.json`), remplacement de `Math.random()` par `src/utils/cryptoRandom.ts`, masquage `moderatedBy`, en-têtes de sécurité confirmés dans `server.ts`, `LegalDocsModal.tsx`, code-splitting `React.lazy`, refonte `AdminDashboard.tsx` (19 listeners → `refreshAdminData()` + 3 files temps réel), `toMillis → 0`, `EMPLOYEE_CODE_SECRET` fail-closed `503` en prod, génération de `package-lock.json`. |
| **Lot 4** | Conversion de 17 images JPG actives en **WebP** (`15,35 Mo → 1,81 Mo`, **-88,2 %**), `manualChunks` Vite (`index-*.js` : `478 Ko gz → ~50 Ko gz`), premiers tests financiers (`tests/financial.test.ts` : 7/7), nettoyage de wording dans `ledgerReconciliation.ts`. |
| **Lot 5 (Option B)** | Mise à niveau `esbuild` (`^0.25.0 → ^0.28.0`), suppression de l'actif orphelin `koracapital_app_icon_1798306234503.jpg` (`410 Ko`), extraction pure `src/utils/tradingMath.ts`, ajout de `tests/trading-and-schedule.test.ts` (+8 tests → **15/15**). |
| **Lot 6** | Déplacement de `eslint` et `@firebase/eslint-plugin-security-rules` en `devDependencies`, `npm audit --omit=dev` → **`0` vulnérabilité**, plan d'architecture serveur P0/P1. |
| **Lot 7 (P0-3)** | Création de `server/saspayStore.ts`, branchement dans `server.ts`, verrouillage deny-all des 3 collections serveur SasPay dans `firestore.rules`, déploiement validé, ajout de `tests/saspay-store.test.ts` (+3 tests → **18/18**). |
| **Lot 8 (P0-1 + API produits)** | Création de `server/financialActions.ts`, ajout de `GET /api/products`, `POST /api/investments/subscribe`, `/sync-gains`, `/withdrawals/request`, branchement `callFinancialApi` avec fallback compensateur `503`, ajout de `tests/financial-actions.test.ts` (+5 tests → **23/23**). |
| **Lot 9 (P0-2 Trading 70/30)** | Création de `server/tradingActions.ts`, ajout de `POST /api/trading/orders/open` & `/close` sur cotations serveur autoritaires, branchement `callTradingApi` avec fallback compensateur, ajout de `tests/trading-actions.test.ts` (+3 tests → **26/26**). |
| **Lot 10 (transition sûre)** | Sonde IAM en direct confirmant `code=7 PERMISSION_DENIED` ; maintien volontaire d'Action B (`users`, `tradingWallets`, `tradingOrders`) pour zéro coupure jusqu'à activation IAM. |
| **Lot 11 (P1-4 Claims)** | Création de `server/adminClaims.ts`, script CLI `scripts/set-admin-claim.ts`, route `POST /api/admin/claims/bootstrap`, `isAdmin()` mis à jour pour accepter `request.auth.token.admin == true` OU email fondateur vérifié. |
| **Lot 12 (P2 Résilience & Storage)** | Extraction `server/rateLimiter.ts`, ajout `src/services/proofStorageService.ts` + intégration `communityService.ts` (repli base64), élargissement regex `firestore.rules` pour Storage HTTPS, suite `tests/lots-10-12-and-products.test.ts` (+4 tests → **30/30**). |
| **Lot Bonus (Admin Produits)** | Création de `src/services/productCatalogService.ts`, `src/components/admin/AdminProductsSection.tsx`, onglet Admin `Catalogue Produits`, règle Firestore #40 `investmentProducts/{productId}` avec plafond de solvabilité `4×`. |
| **Connexion catalogue dynamique** | Création de `src/hooks/useProductCatalog.ts`, cache + notifications temps réel dans `productCatalogService.ts`, branchement complet sur `LandingPage`, `InvestmentsSection`, `OverviewSection`, `WalletSection`, `Charts4K`, `koraService`, `server/financialActions.ts`, `GET /api/products` et `firestore.rules` (`isValidPlanId` / `isValidInvestmentPlanTuple` vérifiant les produits actifs et leur correspondance exacte ; `planName <= 48`). Correctif `getAdminDb() → adminFirestore` dans `server.ts`. |
| **Téléchargement docs & Option 1 (Starter Tier)** | Ajout de `GET /api/admin/documentation/download` et bouton `Docs (.md)` dans `AdminDashboard.tsx`. Désactivation propre des appels Admin SDK Firestore/Auth nécessitant IAM sur Starter Tier (`adminFirestore = null`, `SasPayPersistenceStore(null)`, `GET /api/products` direct, `POST /api/admin/claims/bootstrap` → `503 starter_tier_no_iam`, et court-circuit `VITE_SERVER_ADMIN_IAM` côté client pour zéro erreur `503`). |

---

## 7. État de vérification technique actuel

| Contrôle | Statut |
| :--- | :--- |
| **`npm test`** | **30 / 30 réussis** (0 échec) |
| **`npx eslint firestore.rules`** | **0 erreur, 0 avertissement** |
| **Déploiement `firestore.rules` (`DeployRules`)** | **Réussi** |
| **`compile_applet` (`vite build`)** | **Succès** |
| **`lint_applet` (`tsc --noEmit`)** | **0 erreur** |
| **`npm audit --omit=dev`** | **0 vulnérabilité** |
| **`restart_dev_server`** | **Redémarré avec succès** |

---

## 8. État de sécurité & Actions restantes avant ouverture publique

### Verdict actuel (Option 1 — Projet Starter Tier)
- **Pour tests privés, démonstration et validation fonctionnelle** : prêt, propre, sans erreurs `PERMISSION_DENIED` serveur ni démos factices.
- **Pour ouverture publique avec argent réel** : **déconseillé tant que le projet reste en Starter Tier**, car sans backend Firestore privilégié (IAM), les écritures financières passent par le SDK client encadré par `firestore.rules`.

### Limites connues sur Starter Tier
1. **`users` Action B (`firestore.rules`)** : reste nécessaire côté client ; un utilisateur appelant Firestore directement pourrait modifier `withdrawBalance` (plafond `+10 000 000 FCFA` par écriture) ou `investedReferralsCount` / `isAmbassador`.
2. **`tradingWallets` Action B (`firestore.rules`)** : reste nécessaire côté client ; un membre avec `lockedBalance > 0` pourrait libérer la mise côté client jusqu'à `5 × lockedBalance + 1 000 FCFA`.
3. **SasPay en mémoire bornée** : sans accès Firestore serveur, la déduplication webhook et les statuts vérifiés vivent en mémoire serveur (réinitialisés à chaque redémarrage).
4. **Rôle admin & secrets** : accès admin contrôlé par l'email fondateur vérifié (`zakylarson6@gmail.com`) dans `firestore.rules`. En production, définir `EMPLOYEE_CODE_SECRET` (≥ 16 caractères, 32+ recommandés).

### Évolution future si vous passez en production réelle
1. Mettre à niveau (« Upgrade ») le projet sur Google Cloud (`https://console.cloud.google.com/welcome`) et attacher un compte de facturation (`https://docs.cloud.google.com/docs/starter-tier`).
2. Accorder `roles/datastore.user` (et optionnellement `roles/firebaseauth.admin`) au compte de service d'exécution (et vérifier séparément le compte de service publié).
3. Réactiver `adminFirestore`, définir `VITE_SERVER_ADMIN_IAM=true`, puis supprimer les clauses **Action B** dans `firestore.rules` et redéployer.

---

## 9. Variables d'environnement & Commandes utiles

### Variables (`.env.example`)
- `GEMINI_API_KEY` — Clé API Gemini côté serveur
- `APP_URL` — URL publique de l'application
- `SASPAY_API_KEY` — Clé API SasPay serveur uniquement (`sk_test_...` / `sk_live_...`)
- `SASPAY_WEBHOOK_SECRET` — Secret HMAC de vérification des webhooks SasPay
- `SASPAY_BASE_URL` — URL de base API SasPay (défaut : `https://api.saspay.me/api/v1`)
- `EMPLOYEE_CODE_SECRET` — Secret HMAC persistant (32+ caractères recommandés) pour les codes d'équipe
- `RESEND_API_KEY` — Clé API Resend côté serveur pour les e-mails d'alerte d'inscription
- `RESEND_FROM_EMAIL` — Expéditeur Resend (optionnel, défaut `KoraCapital <onboarding@resend.dev>`)
- `ADMIN_NOTIFY_EMAIL` — Adresse de réception des alertes d'inscription (défaut `zakylarson6@gmail.com`)
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` — Paire VAPID pour les notifications push PWA en arrière-plan (`npx web-push generate-vapid-keys`)

### Scripts npm & CLI
```bash
npm run dev              # Serveur Express + Vite dev (port 3000)
npm run build            # Compilation production Vite
npm start                # Démarrage production (NODE_ENV=production tsx server.ts)
npm run lint             # Vérification TypeScript (tsc --noEmit)
npm test                 # Suite de 30 tests unitaires & intégration simulée
npm run saspay:check     # Diagnostic CLI configuration SasPay
npx eslint firestore.rules
npx tsx scripts/set-admin-claim.ts <email> [--revoke]
```

> **Note de maintenance** : les règles Firebase Storage ne sont pas encore configurées séparément ; les preuves communautaires retombent automatiquement et sans erreur sur un encodage base64 compressé dans Firestore tant que Storage n'est pas activé. Pensez également à relire `firestore.rules` et à vérifier le compte de service de production avant toute ouverture publique large.
