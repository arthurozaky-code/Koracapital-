# Déploiement KoraCapital via GitHub Pages & Render

Le frontend KoraCapital est publié sur GitHub Pages à l’adresse **https://arthurozaky-code.github.io/Koracapital-/**. L’API reste hébergée sur Render et l’application mobile s’installe comme PWA depuis le navigateur.

> **Sécurité** : ne placez **jamais** de clé API, de fichier `.env` ou de secret de signature dans GitHub. Toutes les valeurs secrètes se saisissent uniquement dans **Render → Environment**.

---

## 1. Envoyer le projet vers un dépôt GitHub

1. Dans AI Studio, cliquez sur le bouton **GitHub**.
2. Créez ou sélectionnez le dépôt GitHub `arthurozaky-code/Koracapital-`.
3. Validez la synchronisation. Le fichier `.gitignore` exclut automatiquement `.env*`, les clés (`*.pem`, `*.key`, `*.jks`) et tout fichier de compte de service Firebase.

Après chaque push sur `main`, `.github/workflows/deploy-pages.yml` construit et publie le frontend. Dans **GitHub → Settings → Pages**, la source doit être **GitHub Actions**.

---

## 2. Déployer sur Render

1. Connectez-vous sur [render.com](https://render.com) avec votre compte GitHub.
2. Cliquez sur **New → Blueprint** (recommandé) et sélectionnez votre dépôt privé `koracapital`.
   - Render détecte automatiquement `render.yaml` (`npm install --include=dev && npm run build`, démarrage `npm start`, région `Frankfurt`, test de santé `/api/health`).
3. *(Alternative manuelle via **New → Web Service**)* :
   - **Runtime** : Node
   - **Build Command** : `npm install --include=dev && npm run build`
   - **Start Command** : `npm start`
   - **Health Check Path** : `/api/health`

---

## 3. Renseigner les variables d'environnement dans Render

Dans **Render → votre service → Environment**, renseignez :

| Variable | Valeur à saisir |
| --- | --- |
| `NODE_ENV` | `production` |
| `APP_URL` | `https://arthurozaky-code.github.io/Koracapital-` — URL du frontend public |
| `CORS_ALLOWED_ORIGINS` | `https://arthurozaky-code.github.io` — origine GitHub Pages, sans le chemin du dépôt |
| `GEMINI_API_KEY` | Votre clé API Gemini (pour l'Assistante IA) |
| `SASPAY_API_KEY` | Votre clé serveur SasPay (`sk_test_...` en test, `sk_live_...` en production) |
| `SASPAY_WEBHOOK_SECRET` | Votre secret HMAC-SHA256 hexadécimal (64 caractères) |
| `SASPAY_BASE_URL` | Optionnel (laisser vide pour `https://api.saspay.me/api/v1`) |

Cliquez sur **Save Changes** (Render redéploie automatiquement le serveur).

---

## 4. Autoriser le domaine dans Firebase Authentication

Pour que la connexion Google fonctionne sur le frontend GitHub Pages :

1. Ouvrez **Firebase Console** → projet `KoraCapital` → **Authentication → Settings → Authorized domains**.
2. Cliquez sur **Add domain** et ajoutez `arthurozaky-code.github.io` (sans `https://` ni le chemin `/Koracapital-/`). Si l’URL Render sert aussi directement le frontend, ajoutez également son nom d’hôte.

---

## 5. Installation Android

L’application est distribuée comme **PWA** : ouvrez l’URL GitHub Pages dans Chrome ou Edge, puis choisissez **Installer l’application**. Sur iPhone/iPad, utilisez Safari → **Partager** → **Sur l’écran d’accueil**. Aucun APK signé n’est encore publié ; l’écran d’installation ne doit pas être interprété comme un lien de téléchargement APK.

---

## 6. Vérifier et enregistrer le webhook dans SasPay

1. Ouvrez dans un onglet privé :
   - `https://<votre-service>.onrender.com/api/health` → doit afficher `{"status":"ok",...}`
   - `https://<votre-service>.onrender.com/api/webhooks/saspay` → doit afficher **`{"ok":true}`**
2. Dans **SasPay (`app.saspay.me`) → Développeur → Webhooks → Ajouter un endpoint** :
   - **URL de l'endpoint** : `https://<votre-service>.onrender.com/api/webhooks/saspay`
   - **Secret de signature** : collez **exactement la même valeur** que `SASPAY_WEBHOOK_SECRET` dans Render *(ne laissez pas le champ vide, sinon SasPay générera un secret différent)*.
3. Validez : SasPay enregistre l'endpoint immédiatement.

---

## 7. Points d'attention en production

- **Plan gratuit Render** : le serveur se met en veille après **15 minutes** d'inactivité (le premier appel prend ~30–50 s). Ouvrez l'URL `/api/webhooks/saspay` juste avant de cliquer « Ajouter l'endpoint » dans SasPay pour que le serveur soit bien réveillé. Pour un encaissement continu sans latence, passez au plan Starter (toujours actif).
- **Retraits automatiques via API SasPay** : si vous déclenchez des payouts depuis Render, pensez à ajouter les adresses IP sortantes de Render dans la liste blanche de votre tableau de bord SasPay.
- **Confidentialité** : aucune info technique liée aux paiements (prestataire, clés, webhook, mode de frais) n'est visible par les utilisateurs ou employés ; seule la console administrateur (`zakylarson6@gmail.com`) y a accès.
