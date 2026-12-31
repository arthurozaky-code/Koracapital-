import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileCode2,
  Info,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { publicAssetUrl } from '../../utils/apiUrl';
import { normalizeAndroidCertificateFingerprint } from '../../utils/androidAssetLinks';

function downloadTextFile(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const MobileAppSection: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);
  const [certificateFingerprint, setCertificateFingerprint] = useState('');

  const originUrl =
    typeof window !== 'undefined' && window.location.origin
      ? new URL(import.meta.env.BASE_URL, window.location.origin).toString().replace(/\/$/, '')
      : 'https://koracapital.app';
  const hostName = (() => {
    try {
      return new URL(originUrl).hostname;
    } catch {
      return 'koracapital.app';
    }
  })();

  const handleDownloadTwa = () => {
    const manifest = {
      packageId: 'com.koracapital.cemac.app',
      host: hostName,
      name: 'KoraCapital',
      launcherName: 'KoraCapital',
      display: 'standalone',
      themeColor: '#F8FAFC',
      navigationColor: '#F8FAFC',
      backgroundColor: '#F8FAFC',
      enableNotifications: true,
      startUrl: import.meta.env.BASE_URL,
      iconUrl: new URL('pwa-512x512.png', `${originUrl}/`).toString(),
      maskableIconUrl: new URL('pwa-maskable-512x512.png', `${originUrl}/`).toString(),
      splashScreenFadeOutDuration: 300,
      signingKey: {
        path: './android.keystore',
        alias: 'koracapital',
      },
      appVersionName: '1.0.0',
      appVersionCode: 1,
      shortcuts: [],
      generatorApp: 'bubblewrap-cli',
      webManifestUrl: new URL('manifest.webmanifest', `${originUrl}/`).toString(),
      fallbackType: 'customtabs',
      orientation: 'portrait',
    };
    downloadTextFile('twa-manifest.json', JSON.stringify(manifest, null, 2));
    setDownloadedFile('twa-manifest.json');
  };

  const handleDownloadCapacitor = () => {
    const config = {
      appId: 'com.koracapital.cemac.app',
      appName: 'KoraCapital',
      webDir: 'dist',
      server: {
        url: originUrl,
        cleartext: false,
      },
      android: {
        backgroundColor: '#F8FAFC',
        allowMixedContent: false,
      },
    };
    downloadTextFile('capacitor.config.json', JSON.stringify(config, null, 2));
    setDownloadedFile('capacitor.config.json');
  };

  const handleDownloadGuide = () => {
    const guide = `# Kit Officiel Android APK — KoraCapital

## Option 1 : Installation immediate hors Chrome (PWA autonome)
- Android / Chrome / Edge : touchez "Installer l'application" depuis KoraCapital.
- iPhone / iPad (Safari) : Partager -> Sur l'ecran d'accueil.
L'application s'execute sans barre de navigateur, avec icone officielle et cache hors ligne.

## Option 2 : Compiler un vrai APK signe via Bubblewrap (Google TWA officiel)
Prerequis : Node.js 18+, JDK 17+, Android SDK.

1. Placez twa-manifest.json dans un nouveau dossier vide.
2. Installez Bubblewrap :
   npm install -g @bubblewrap/cli
3. Initialisez le projet Android officiel :
   bubblewrap init --manifest ${originUrl}/manifest.webmanifest
4. Generez votre cle privee (keystore) et compilez l'APK / AAB signe :
   bubblewrap build
5. Recuperation du binaire signe :
   - app-release-signed.apk (distribution directe)
   - app-release-bundle.aab (publication officielle Google Play Store)

## Option 3 : Compiler via Capacitor + Android Studio
1. Placez capacitor.config.json a la racine du projet.
2. Executez :
   npm install @capacitor/core @capacitor/cli @capacitor/android
   npm run build
   npx cap add android
   npx cap open android
3. Dans Android Studio : Build -> Generate Signed Bundle / APK.
4. Associez le fingerprint SHA-256 dans /.well-known/assetlinks.json pour valider le domaine officiel.

Important : ne diffusez jamais un APK non signe ou compile depuis une source inconnue.
`;
    downloadTextFile('GUIDE_APK_OFFICIEL_KORACAPITAL.md', guide, 'text/markdown');
    setDownloadedFile('GUIDE_APK_OFFICIEL_KORACAPITAL.md');
  };

  const handleDownloadAssetLinks = () => {
    const fingerprint = normalizeAndroidCertificateFingerprint(certificateFingerprint);
    if (!fingerprint) {
      window.alert('Saisissez une empreinte SHA-256 valide, par exemple AA:BB:CC:...');
      return;
    }

    const assetLinks = [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          package_name: 'com.koracapital.cemac.app',
          sha256_cert_fingerprints: [fingerprint],
        },
      },
    ];
    downloadTextFile('assetlinks.json', JSON.stringify(assetLinks, null, 2), 'application/json');
    setDownloadedFile('assetlinks.json');
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#BFDBFE] p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-start gap-4 max-w-2xl">
          <img
            src={publicAssetUrl('/pwa-192x192.png')}
            alt="Icône officielle KoraCapital"
            className="w-16 h-16 rounded-2xl border border-[#BFDBFE] shrink-0 object-cover"
          />
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[#1E40AF]">Application autonome · Sans barre Chrome</p>
            <h2 className="text-xl font-extrabold text-[#0F172A] font-display tracking-tight">
              Installer KoraCapital &amp; Kit Officiel APK Android
            </h2>
            <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
              Ajoutez KoraCapital comme application autonome sur votre téléphone pour quitter le mode navigateur Chrome, avec lancement plein écran, icône officielle et cache hors ligne.
            </p>
          </div>
        </div>

        <div className="shrink-0 flex flex-col items-stretch sm:items-end gap-2">
          {isInstalled ? (
            <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
              <CheckCircle2 className="w-4 h-4" />
              <span>Application déjà installée</span>
            </div>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={() => void install()}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#1E40AF] text-white text-xs font-extrabold hover:brightness-105 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Installer l’application maintenant</span>
            </button>
          ) : (
            <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] px-4 py-3 text-xs text-[#475569] max-w-xs">
              {isIOS ? (
                <>Sur Safari iPhone/iPad : touchez <strong>Partager</strong> puis <strong>Sur l’écran d’accueil</strong>.</>
              ) : (
                <>Ouvrez KoraCapital dans Chrome ou Edge sur mobile/ordinateur et choisissez <strong>Installer l’application</strong> dans le menu du navigateur.</>
              )}
            </div>
          )}
          <span className="text-[11px] text-[#64748B]">
            Format standard W3C PWA · TLS HTTPS obligatoire
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-3">
          <div className="flex items-center gap-2.5 text-[#1E40AF]">
            <Smartphone className="w-5 h-5" />
            <h3 className="text-sm font-bold text-[#0F172A]">1. Installation PWA immédiate</h3>
          </div>
          <p className="text-xs text-[#475569] leading-relaxed">
            Supprime la barre d’adresse Chrome, ajoute l’icône dorée KoraCapital sur l’écran d’accueil et synchronise les mises à jour automatiquement sans téléchargement manuel risqué.
          </p>
          <ul className="text-[11px] text-[#64748B] space-y-1.5">
            <li>· Android (Chrome, Edge, Samsung Internet)</li>
            <li>· iOS (Safari — Ajouter à l’écran d’accueil)</li>
            <li>· Windows / macOS (application bureau dédiée)</li>
          </ul>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-3">
          <div className="flex items-center gap-2.5 text-[#1E40AF]">
            <ShieldCheck className="w-5 h-5" />
            <h3 className="text-sm font-bold text-[#0F172A]">2. Sécurité &amp; Légalité APK</h3>
          </div>
          <p className="text-xs text-[#475569] leading-relaxed">
            Un fichier <span className="font-mono text-[#0F172A]">.apk</span> légitime doit être signé avec une clé privée Android (<span className="font-mono">keystore</span>) appartenant à KoraCapital. Pour votre sécurité, aucun binaire non signé n’est servi depuis le navigateur.
          </p>
          <p className="text-[11px] text-amber-800 flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>Utilisez le kit officiel ci-dessous pour générer un APK ou AAB prêt pour Google Play.</span>
          </p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-3">
          <div className="flex items-center gap-2.5 text-[#1E40AF]">
            <FileCode2 className="w-5 h-5" />
            <h3 className="text-sm font-bold text-[#0F172A]">3. Kit officiel APK signé</h3>
          </div>
          <p className="text-xs text-[#475569] leading-relaxed">
            Téléchargez les fichiers de configuration pré-remplis pour compiler votre APK officiel via Bubblewrap (TWA Google) ou Capacitor + Android Studio.
          </p>
          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={handleDownloadTwa}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#FFFFFF] border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] hover:border-[#BFDBFE] cursor-pointer"
            >
              <span>twa-manifest.json (Google TWA)</span>
              <Download className="w-3.5 h-3.5 text-[#1E40AF]" />
            </button>
            <button
              type="button"
              onClick={handleDownloadCapacitor}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#FFFFFF] border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] hover:border-[#BFDBFE] cursor-pointer"
            >
              <span>capacitor.config.json (Android Studio)</span>
              <Download className="w-3.5 h-3.5 text-[#1E40AF]" />
            </button>
            <button
              type="button"
              onClick={handleDownloadGuide}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-xs font-bold text-[#1E40AF] hover:bg-[#EFF6FF] cursor-pointer"
            >
              <span>Guide complet de signature APK</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
            <div className="space-y-2 rounded-lg border border-[#E2E8F0] p-3">
              <label htmlFor="apk-certificate-fingerprint" className="block text-[11px] font-bold text-[#475569]">
                Empreinte SHA-256 du certificat Android
              </label>
              <input
                id="apk-certificate-fingerprint"
                type="text"
                value={certificateFingerprint}
                onChange={(event) => setCertificateFingerprint(event.target.value)}
                placeholder="AA:BB:CC:..."
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-[11px] font-mono text-[#0F172A]"
              />
              <button
                type="button"
                onClick={handleDownloadAssetLinks}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#FFFFFF] border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] hover:border-[#BFDBFE] cursor-pointer"
              >
                <span>assetlinks.json (domaine vérifié)</span>
                <Download className="w-3.5 h-3.5 text-[#1E40AF]" />
              </button>
            </div>
          </div>
          {downloadedFile && (
            <p className="text-[11px] text-emerald-700">
              Fichier téléchargé : <span className="font-mono">{downloadedFile}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
