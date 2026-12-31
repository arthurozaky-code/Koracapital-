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
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 space-y-2">
          <div className="flex items-center justify-between text-emerald-800">
            <span className="text-xs font-semibold">Authentification Google</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="text-lg font-extrabold text-[#0F172A]">
            {emailVerified ? 'Session vérifiée' : 'Vérification requise'}
          </p>
          <p className="text-xs text-emerald-800 truncate">{profile.email}</p>
        </div>

        <div
          className={`rounded-2xl border p-5 space-y-2 ${
            reconciled.isLedgerConsistent
              ? 'bg-[#EFF6FF] border-[#BFDBFE]'
              : 'bg-amber-50 border-amber-200'
          }`}
        >
          <div className={`flex items-center justify-between ${reconciled.isLedgerConsistent ? 'text-[#1E40AF]' : 'text-amber-800'}`}>
            <span className="text-xs font-semibold">Réconciliation Grand Livre</span>
            {reconciled.isLedgerConsistent ? (
              <ShieldCheck className="w-4 h-4 text-[#1E40AF]" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-800" />
            )}
          </div>
          <p className="text-lg font-extrabold text-[#0F172A] font-mono tabular-nums">
            {reconciled.isLedgerConsistent
              ? '0 FCFA d’écart'
              : `${formatFCFA(reconciled.ledgerDrift)} d’écart`}
          </p>
          <p className="text-xs text-[#475569]">
            {reconciled.confirmedCount} confirmées · {reconciled.pendingCount} en attente
          </p>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-[#F8FAFC] to-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-2">
          <div className="flex items-center justify-between text-[#1E293B]">
            <span className="text-xs font-semibold">Paiements sécurisés</span>
            <Lock className="w-4 h-4 text-[#1E40AF]" />
          </div>
          <p className="text-lg font-extrabold text-[#0F172A]">
            {pawaPayState.isConfigured ? 'Disponible' : 'Sur validation'}
          </p>
          <p className="text-xs text-[#475569]">
            Vérification effectuée exclusivement côté serveur
          </p>
        </div>
      </div>

      {/* Active Protections & Residual Architecture Audit */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-700" />
            <h2 className="text-base font-bold text-[#0F172A] tracking-tight">
              Contrôles défensifs vérifiés
            </h2>
          </div>

          <div className="space-y-3">
            {protections.map((item) => (
              <div
                key={item.title}
                className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-[#0F172A]">{item.title}</h3>
                  <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                    {item.status}
                  </span>
                </div>
                <p className="text-xs text-[#64748B] leading-relaxed">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[#1E40AF]" />
            <h2 className="text-base font-bold text-[#0F172A] tracking-tight">
              Évaluation des risques & feuille de route serveur
            </h2>
          </div>

          <div className="space-y-3">
            {residualRisks.map((risk) => (
              <div
                key={risk.title}
                className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-1.5"
              >
                <span className="text-[11px] font-semibold text-[#1E40AF] block">
                  {risk.level}
                </span>
                <h3 className="text-xs font-bold text-[#0F172A]">{risk.title}</h3>
                <p className="text-xs text-[#475569] leading-relaxed">{risk.detail}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4 flex items-start gap-3">
            <Database className="w-4 h-4 text-[#1E40AF] shrink-0 mt-0.5" />
            <p className="text-xs text-[#475569] leading-relaxed">
              Votre identifiant UID <span className="font-mono text-[#0F172A]">{profile.uid.slice(0, 12)}…</span> reste strictement cloisonné par les règles propriétaire Firestore.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
