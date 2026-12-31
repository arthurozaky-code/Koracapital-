import React, { useMemo, useState } from 'react';
import { Pause, Play, ShieldCheck } from 'lucide-react';
import { PublicVerifiedProof } from '../types/kora';
import { MOBILE_OPERATORS, formatFCFA } from '../constants/koraData';

interface LiveProofBanderoleProps {
  proofs: PublicVerifiedProof[];
  compact?: boolean;
  onCtaClick?: () => void;
}

function formatProofTickerEntry(proof: PublicVerifiedProof): string {
  const opLabel = MOBILE_OPERATORS[proof.operator]?.shortName || 'Mobile Money';
  if (proof.proofKind === 'investment') {
    const planLabel = proof.planName ? ` · ${proof.planName}` : '';
    return `Investissement vérifié : ${proof.displayNameShort} · ${formatFCFA(proof.amountNet)}${planLabel}`;
  }
  return `Retrait vérifié : ${proof.displayNameShort} · ${formatFCFA(proof.amountNet)} net · ${opLabel}`;
}

export const LiveProofBanderole: React.FC<LiveProofBanderoleProps> = ({
  proofs,
  compact = false,
  onCtaClick,
}) => {
  const [paused, setPaused] = useState(false);

  const items = useMemo(() => {
    if (proofs.length > 0) {
      return proofs.slice(0, 14).map((proof) => ({
        key: proof.id,
        label: formatProofTickerEntry(proof),
        isProof: true,
      }));
    }
    return [
      {
        key: 'empty-1',
        label: 'Transparence KoraCapital : seuls les retraits et investissements approuvés apparaissent ici',
        isProof: false,
      },
      {
        key: 'empty-2',
        label: 'Investissement dès 3 500 FCFA et parcours de télétravail structuré de Stagiaire à Employé',
        isProof: false,
      },
      {
        key: 'empty-3',
        label: 'Zéro chiffre inventé · chaque preuve affichée est vérifiée par la modération',
        isProof: false,
      },
    ];
  }, [proofs]);

  const marqueeLoop = useMemo(() => [...items, ...items], [items]);

  return (
    <div
      role="region"
      aria-label="Fil d'activité vérifiée KoraCapital"
      className={`kora-ticker-bar relative w-full overflow-hidden border-b border-slate-200 bg-[#F8FAFC] text-slate-800 ${
        compact ? 'h-8' : 'h-8'
      }`}
    >
      <div className="mx-auto flex h-full w-full items-center">
        <div className="z-10 flex h-full shrink-0 items-center gap-1.5 border-r border-slate-200 bg-[#EFF6FF] px-3 text-[11px] font-semibold tracking-[0.06em] text-[#1E40AF]">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">{proofs.length > 0 ? 'Vérifié' : 'Transparence'}</span>
        </div>

        <div className="group relative flex h-full min-w-0 flex-1 items-center overflow-hidden">
          <div
            className={`kora-ticker-track flex w-max items-center whitespace-nowrap ${
              paused ? 'kora-ticker-paused' : ''
            }`}
          >
            {marqueeLoop.map((entry, idx) => (
              <span
                key={`${entry.key}-${idx}`}
                className="inline-flex items-center gap-2 px-5 text-xs font-medium text-slate-700 tabular-nums"
              >
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    entry.isProof ? 'bg-[#1E40AF]' : 'bg-slate-400'
                  }`}
                  aria-hidden="true"
                />
                {onCtaClick ? (
                  <button
                    type="button"
                    onClick={onCtaClick}
                    className="cursor-pointer transition-colors hover:text-[#1E40AF]"
                  >
                    {entry.label}
                  </button>
                ) : (
                  <span>{entry.label}</span>
                )}
              </span>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPaused((prev) => !prev)}
          aria-label={paused ? 'Reprendre le bandeau défilant' : 'Mettre en pause le bandeau défilant'}
          title={paused ? 'Reprendre le défilement' : 'Mettre en pause'}
          className="z-10 flex h-full shrink-0 items-center justify-center border-l border-slate-200 bg-white px-2.5 text-slate-600 transition-colors hover:text-[#1E40AF] cursor-pointer"
        >
          {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
        </button>
      </div>
    </div>
  );
};
