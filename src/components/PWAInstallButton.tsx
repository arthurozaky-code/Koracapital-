import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
  onOpenCenter?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = '',
  onOpenCenter,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
      return;
    }
    if (onOpenCenter) {
      onOpenCenter();
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white text-slate-800 hover:border-[#1E40AF] hover:text-[#1E40AF] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-1.5 text-xs font-semibold' : 'px-4 py-2 text-xs font-semibold'
        } ${className}`}
      >
        {isInstallable ? <Download className="w-3.5 h-3.5 shrink-0" /> : <Smartphone className="w-3.5 h-3.5 shrink-0" />}
        <span>{isInstallable ? 'Installer l’app' : isIOS ? 'Installer sur iOS' : 'App Mobile / APK'}</span>
      </button>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-xl bg-white border border-slate-200 p-6 text-slate-900 space-y-4 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-bold font-display">Installer KoraCapital sur iOS</h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Fermer le guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="text-xs text-slate-600 space-y-2.5 list-decimal list-inside leading-relaxed">
              <li>
                Ouvrez KoraCapital dans <strong>Safari</strong>.
              </li>
              <li>
                Touchez l’icône <strong>Partager</strong> en bas de l’écran.
              </li>
              <li>
                Sélectionnez <strong>Sur l’écran d’accueil</strong> puis confirmez <strong>Ajouter</strong>.
              </li>
            </ol>
            <p className="text-[11px] text-slate-500">
              L’application s’ouvrira alors en plein écran, sans barre de navigateur.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 rounded-lg bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-16 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-700 border border-amber-800 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Mode hors ligne — interface en cache active</span>
    </div>
  );
};
