import React, { useEffect } from 'react';
import { AlertTriangle, FileText, ShieldCheck, X } from 'lucide-react';
import {
  formatFCFA,
  MIN_DEPOSIT_FCFA,
  MIN_WITHDRAWAL_FCFA,
  WELCOME_BONUS_FCFA,
  WITHDRAWAL_FEE_RATE,
} from '../constants/koraData';

export type LegalDocKey = 'terms' | 'privacy' | 'risk';

interface LegalDocsModalProps {
  docKey: LegalDocKey | null;
  onClose: () => void;
}

const DOC_META: Record<
  LegalDocKey,
  {
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    sections: Array<{ heading: string; body: string[] }>;
  }
> = {
  terms: {
    title: 'Conditions générales d’utilisation',
    subtitle: 'Règles de fonctionnement du compte, du double portefeuille et des retraits',
    icon: <FileText className="w-5 h-5 text-[#1E40AF]" />,
    sections: [
      {
        heading: '1. Objet de la plateforme',
        body: [
          'KoraCapital est une plateforme numérique libellée en FCFA (XAF) permettant d’accéder à des contrats à durée déterminée (90 à 100 jours), à un module éducatif et opérationnel de Trading IA (répartition 70/30 des gains nets), à un programme de parrainage facultatif et à un parcours structuré de télétravail.',
          'L’inscription est gratuite et accessible sans code de parrainage obligatoire pour les visiteurs arrivant seuls.',
        ],
      },
      {
        heading: '2. Séparation stricte du double portefeuille',
        body: [
          `Portefeuille Dépôt : alimenté exclusivement par des dépôts vérifiés (minimum ${formatFCFA(MIN_DEPOSIT_FCFA)}). Il sert uniquement à souscrire aux contrats disponibles (1 souscription maximum par palier).`,
          `Bonus de bienvenue : un bonus unique de ${formatFCFA(WELCOME_BONUS_FCFA)} verrouillé dans le Portefeuille Dépôt est attribué lors du premier dépôt vérifié éligible. Ce bonus n’est pas directement retirable et sert exclusivement à compléter un contrat.`,
          'Portefeuille Retrait : reçoit les gains journaliers crédités, les primes de parrainage acquises et les salaires validés. Il ne peut jamais être transféré vers le Portefeuille Dépôt.',
        ],
      },
      {
        heading: '3. Retraits, frais et horaires',
        body: [
          `Seuil minimum de retrait : ${formatFCFA(MIN_WITHDRAWAL_FCFA)} brut, avec des frais de service fixes de ${Math.round(WITHDRAWAL_FEE_RATE * 100)} %.`,
          'Traitement estimé sous 1 h à 2 h pendant les heures ouvrables (lundi au vendredi, 08 h 00 – 19 h 00 WAT, UTC+1), hors week-ends et jours fériés officiels.',
        ],
      },
      {
        heading: '4. Comportement et sécurité du compte',
        body: [
          'Chaque utilisateur s’engage à fournir des informations exactes et à soumettre uniquement des preuves de transaction authentiques. Toute tentative de falsification, de doublon ou de contournement entraîne le blocage de la preuve et la suspension éventuelle du compte.',
        ],
      },
    ],
  },
  privacy: {
    title: 'Politique de confidentialité',
    subtitle: 'Protection, anonymisation et minimisation des données personnelles',
    icon: <ShieldCheck className="w-5 h-5 text-emerald-700" />,
    sections: [
      {
        heading: '1. Données collectées',
        body: [
          'Lors de la création du compte, seules les informations nécessaires à l’identification et aux paiements sont enregistrées : nom d’affichage, adresse e-mail vérifiée via Google, pays, opérateur Mobile Money préféré et numéro de téléphone.',
          'Aucune donnée bancaire sensible (numéro de carte complet ou code secret Mobile Money) n’est stockée sur la plateforme.',
        ],
      },
      {
        heading: '2. Masquage et preuves communautaires',
        body: [
          'Les coordonnées personnelles (e-mail, téléphone complet) restent strictement privées. Dans l’espace Communauté et sur la page d’accueil, les preuves validées affichent uniquement un prénom abrégé et un numéro masqué.',
          'Les visiteurs non connectés n’ont accès à aucune donnée personnelle ni identifiant interne.',
        ],
      },
      {
        heading: '3. Sécurité technique',
        body: [
          'Les accès aux bases de données sont soumis à des règles d’autorisation par utilisateur et les clés techniques sensibles demeurent exclusivement côté serveur.',
          'Vous pouvez demander la mise à jour de vos coordonnées depuis les Paramètres de votre espace membre ou contacter le support intégré.',
        ],
      },
    ],
  },
  risk: {
    title: 'Avertissement sur les risques',
    subtitle: 'Information transparente avant toute souscription ou opération de marché',
    icon: <AlertTriangle className="w-5 h-5 text-amber-800" />,
    sections: [
      {
        heading: '1. Aucune garantie absolue ni conseil réglementé',
        body: [
          'Les contenus, simulations, courbes de rendement et analyses affichés sur KoraCapital sont fournis à titre informatif et pédagogique. Ils ne constituent en aucun cas un conseil financier, juridique ou fiscal réglementé.',
          'Avant toute décision financière, vérifiez que le montant engagé correspond à votre budget disponible et à votre tolérance au risque.',
        ],
      },
      {
        heading: '2. Risques liés au module Trading IA',
        body: [
          'Les marchés financiers (indices, devises, matières premières, cryptomonnaies) comportent un risque élevé de volatilité et de perte en capital pouvant atteindre l’intégralité de la mise engagée sur un ordre.',
          'Les outils d’analyse IA assistent la lecture des tendances mais ne garantissent jamais un résultat positif.',
        ],
      },
      {
        heading: '3. Gestion responsable',
        body: [
          'N’engagez jamais des sommes indispensables à vos dépenses essentielles (loyer, santé, alimentation, scolarité). Respectez toujours vos limites personnelles de dépôt.',
        ],
      },
    ],
  },
};

export const LegalDocsModal: React.FC<LegalDocsModalProps> = ({ docKey, onClose }) => {
  useEffect(() => {
    if (!docKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [docKey, onClose]);

  if (!docKey) return null;
  const doc = DOC_META[docKey];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 sm:p-6 bg-[#0F172A]/50 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kora-legal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl my-auto rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-[#E2E8F0] bg-[#FFFFFF]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center shrink-0">
              {doc.icon}
            </div>
            <div className="min-w-0">
              <h2 id="kora-legal-title" className="text-base sm:text-lg font-extrabold text-[#0F172A] font-display">
                {doc.title}
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">{doc.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer shrink-0"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 sm:px-6 py-5 space-y-5 overflow-y-auto text-sm text-[#475569] leading-relaxed">
          {doc.sections.map((section) => (
            <section key={section.heading} className="space-y-2">
              <h3 className="text-sm font-bold text-[#0F172A]">{section.heading}</h3>
              {section.body.map((paragraph, idx) => (
                <p key={idx} className="text-xs sm:text-[13px] text-[#475569] leading-relaxed">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
        </div>

        <div className="px-5 sm:px-6 py-3.5 border-t border-[#E2E8F0] bg-[#FFFFFF] flex items-center justify-between gap-3">
          <p className="text-[11px] text-[#64748B]">
            Document informatif KoraCapital · Mise à jour continue
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#F1F5F9] hover:bg-[#F1F5F9] text-xs font-semibold text-[#0F172A] transition-colors cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
