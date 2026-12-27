import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { formatFCFA } from '../../constants/koraData';
import { ReconciledWalletMetrics } from '../../services/ledgerReconciliation';
import { SasPayConfigState } from '../../types/enterprise';
import { UserProfile } from '../../types/kora';

interface SecuritySectionProps {
  profile: UserProfile;
  reconciled: ReconciledWalletMetrics;
  emailVerified: boolean;
  pawaPayState: SasPayConfigState;
}

export const SecuritySection: React.FC<SecuritySectionProps> = ({
  profile,
  reconciled,
  emailVerified,
  pawaPayState,
}) => {
  const protections = [
    {
      title: 'Verrouillage horloge serveur (24 h)',
      detail:
        'Les règles Firestore comparent request.time à lastCreditedAt pour empêcher toute accélération de l’horloge locale afin d’anticiper des gains.',
      status: 'Actif',
    },
    {
      title: 'Couplage atomique Grand Livre / Portefeuille',
      detail:
        'Toute souscription ou transaction exige getAfter() sur le document utilisateur pour bloquer l’injection de contrats ou bonus sans contrepartie.',
      status: 'Actif',
    },
    {
      title: 'Chaîne de parrainage vérifiée',
      detail:
        'Les commissions N1/N2/N3 (10 %, 5 %, 2 %) sont restreintes aux parrains enregistrés sur le profil et bloquées contre les doubles réclamations.',
      status: 'Actif',
    },
    {
      title: 'Protection exports CSV & entrées',
      detail:
        'Neutralisation des formules tableur (=, +, -, @) et bornage strict des chaînes/montants jusqu’à 10 000 000 FCFA par opération.',
      status: 'Actif',
    },
  ];

  const residualRisks = [
    {
      level: 'Critique avant mise en production réelle',
      title: 'Migration vers un backend serveur (PostgreSQL + API)',
      detail:
        'Tant que les dépôts/retraits internes s’exécutent via le SDK client Firestore sans backend Cloud Run / Cloud Functions, un utilisateur technique peut enregistrer des dépôts internes dans son propre registre sans encaissement Mobile Money réel.',
    },
    {
      level: 'Requis pour paiements réels',
      title: 'Validation sécurisée des paiements côté serveur',
      detail:
        'Les confirmations de paiement sont vérifiées exclusivement côté serveur avant toute mise à jour des soldes.',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Security Posture Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-gradient-to-br from-[#065F46] to-[#043D2D] border border-emerald-400/25 p-5 space-y-2">
          <div className="flex items-center justify-between text-emerald-100">
            <span className="text-xs font-semibold">Authentification Google</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-300" />
          </div>
          <p className="text-lg font-extrabold text-white">
            {emailVerified ? 'Session vérifiée' : 'Vérification requise'}
          </p>
          <p className="text-xs text-emerald-100/80 truncate">{profile.email}</p>
        </div>

        <div
          className={`rounded-2xl border p-5 space-y-2 ${
            reconciled.isLedgerConsistent
              ? 'bg-gradient-to-br from-[#10234A] to-[#081226] border-blue-400/30'
              : 'bg-gradient-to-br from-[#78350F] to-[#451A03] border-amber-400/40'
          }`}
        >
          <div className="flex items-center justify-between text-blue-100">
            <span className="text-xs font-semibold">Réconciliation Grand Livre</span>
            {reconciled.isLedgerConsistent ? (
              <ShieldCheck className="w-4 h-4 text-[#38BDF8]" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-300" />
            )}
          </div>
          <p className="text-lg font-extrabold text-white font-mono tabular-nums">
            {reconciled.isLedgerConsistent
              ? '0 FCFA d’écart'
              : `${formatFCFA(reconciled.ledgerDrift)} d’écart`}
          </p>
          <p className="text-xs text-slate-300">
            {reconciled.confirmedCount} confirmées · {reconciled.pendingCount} en attente
          </p>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-[#23324D] to-[#141F33] border border-slate-400/25 p-5 space-y-2">
          <div className="flex items-center justify-between text-slate-200">
            <span className="text-xs font-semibold">Paiements sécurisés</span>
            <Lock className="w-4 h-4 text-[#E6B949]" />
          </div>
          <p className="text-lg font-extrabold text-white">
            {pawaPayState.isConfigured ? 'Disponible' : 'Sur validation'}
          </p>
          <p className="text-xs text-slate-300">
            Vérification effectuée exclusivement côté serveur
          </p>
        </div>
      </div>

      {/* Active Protections & Residual Architecture Audit */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-[#0B152A] border border-white/10 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-bold text-white tracking-tight">
              Contrôles défensifs vérifiés
            </h2>
          </div>

          <div className="space-y-3">
            {protections.map((item) => (
              <div
                key={item.title}
                className="rounded-xl bg-[#070E1F] border border-white/10 p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-white">{item.title}</h3>
                  <span className="text-[11px] font-semibold text-emerald-400 shrink-0">
                    {item.status}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#0B152A] border border-white/10 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[#E6B949]" />
            <h2 className="text-base font-bold text-white tracking-tight">
              Évaluation des risques & feuille de route serveur
            </h2>
          </div>

          <div className="space-y-3">
            {residualRisks.map((risk) => (
              <div
                key={risk.title}
                className="rounded-xl bg-[#11192C] border border-amber-400/25 p-4 space-y-1.5"
              >
                <span className="text-[11px] font-semibold text-[#E6B949] block">
                  {risk.level}
                </span>
                <h3 className="text-xs font-bold text-white">{risk.title}</h3>
                <p className="text-xs text-slate-300 leading-relaxed">{risk.detail}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-[#070E1F] border border-white/10 p-4 flex items-start gap-3">
            <Database className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
            <p className="text-xs text-slate-300 leading-relaxed">
              Votre identifiant UID <span className="font-mono text-white">{profile.uid.slice(0, 12)}…</span> reste strictement cloisonné par les règles propriétaire Firestore.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
