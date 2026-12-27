import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  Flag,
  ImagePlus,
  Send,
  Users,
  X,
} from 'lucide-react';
import {
  COMMUNITY_BANNER_IMAGE_URL,
  formatFCFA,
  getCountryByCode,
  MOBILE_OPERATORS,
} from '../../constants/koraData';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import {
  prepareCommunityProofImage,
  PreparedProofImage,
  reportCommunityProof,
  submitCommunityProof,
} from '../../services/communityService';
import {
  CommunityProof,
  CommunityProofKind,
  CommunityReportReason,
  FinancialTransaction,
  InvestmentContract,
  UserProfile,
} from '../../types/kora';
import { maskDisplayNameForCommunity, maskPhoneNumber } from '../../utils/authRoles';

interface CommunitySectionProps {
  profile: UserProfile;
  transactions: FinancialTransaction[];
  contracts: InvestmentContract[];
  initialSubTab?: 'gallery' | 'submit';
  initialSubmitKind?: CommunityProofKind;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const REPORT_REASONS: Array<{ id: CommunityReportReason; label: string }> = [
  { id: 'edited_image', label: 'Image modifiée ou retouchée' },
  { id: 'duplicate', label: 'Capture dupliquée ou déjà vue' },
  { id: 'wrong_amount', label: 'Montant incohérent' },
  { id: 'privacy_leak', label: 'Information personnelle visible' },
  { id: 'other', label: 'Autre motif' },
];

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function mapProofDoc(id: string, data: Record<string, unknown>): CommunityProof {
  return {
    id,
    userId: String(data.userId),
    displayNameShort: String(data.displayNameShort),
    countryCode: data.countryCode as CommunityProof['countryCode'],
    operator: data.operator as CommunityProof['operator'],
    maskedPhone: String(data.maskedPhone),
    proofKind: (data.proofKind as CommunityProofKind) || 'withdrawal',
    transactionId: String(data.transactionId),
    contractId: data.contractId ? String(data.contractId) : undefined,
    planName: data.planName ? String(data.planName) : undefined,
    reference: String(data.reference),
    amountNet: Number(data.amountNet),
    imageDataUrl: String(data.imageDataUrl),
    imageSha256: String(data.imageSha256),
    caption: data.caption ? String(data.caption) : undefined,
    status: data.status as CommunityProof['status'],
    reportCount: Number(data.reportCount || 0),
    moderationNote: data.moderationNote ? String(data.moderationNote) : undefined,
    aiAudit: data.aiAudit as CommunityProof['aiAudit'],
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

function aiVerdictLabel(verdict?: string): { text: string; tone: string } {
  if (verdict === 'coherent') return { text: 'Cohérent', tone: 'text-emerald-400' };
  if (verdict === 'suspicious') return { text: 'Suspect', tone: 'text-rose-400' };
  return { text: 'À vérifier', tone: 'text-amber-300' };
}

export const CommunitySection: React.FC<CommunitySectionProps> = ({
  profile,
  transactions,
  contracts,
  initialSubTab = 'gallery',
  initialSubmitKind = 'withdrawal',
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'gallery' | 'submit'>(initialSubTab);
  const [galleryFilter, setGalleryFilter] = useState<'all' | CommunityProofKind>('all');
  const [submitKind, setSubmitKind] = useState<CommunityProofKind>(initialSubmitKind);

  const [approvedProofs, setApprovedProofs] = useState<CommunityProof[]>([]);
  const [myProofs, setMyProofs] = useState<CommunityProof[]>([]);
  const [loading, setLoading] = useState(true);
  const [bannerFailed, setBannerFailed] = useState(false);

  const withdrawalTxs = useMemo(
    () => transactions.filter((t) => t.type === 'withdrawal'),
    [transactions]
  );
  const [selectedTxId, setSelectedTxId] = useState<string>('');
  const [selectedContractId, setSelectedContractId] = useState<string>('');
  const [caption, setCaption] = useState('');
  const [preparedImage, setPreparedImage] = useState<PreparedProofImage | null>(null);
  const [preparingImg, setPreparingImg] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [lightboxProof, setLightboxProof] = useState<CommunityProof | null>(null);
  const [reportTarget, setReportTarget] = useState<CommunityProof | null>(null);
  const [reportReason, setReportReason] = useState<CommunityReportReason>('edited_image');
  const [reportDetails, setReportDetails] = useState('');
  const [reporting, setReporting] = useState(false);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    setSubmitKind(initialSubmitKind);
  }, [initialSubmitKind]);

  useEffect(() => {
    if (!selectedTxId && withdrawalTxs.length > 0) {
      setSelectedTxId(withdrawalTxs[0].id);
    }
  }, [withdrawalTxs, selectedTxId]);

  useEffect(() => {
    if (!selectedContractId && contracts.length > 0) {
      setSelectedContractId(contracts[0].id);
    }
  }, [contracts, selectedContractId]);

  useEffect(() => {
    const qApproved = query(
      collection(db, 'communityProofs'),
      where('status', '==', 'approved'),
      limit(60)
    );
    const unsubApproved = onSnapshot(
      qApproved,
      (snap) => {
        const list = snap.docs.map((d) => mapProofDoc(d.id, d.data()));
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setApprovedProofs(list);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'communityProofs');
      }
    );

    const qMine = query(
      collection(db, 'communityProofs'),
      where('userId', '==', profile.uid),
      limit(30)
    );
    const unsubMine = onSnapshot(
      qMine,
      (snap) => {
        const list = snap.docs.map((d) => mapProofDoc(d.id, d.data()));
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setMyProofs(list);
      },
      () => {
        // Non-blocking fallback
      }
    );

    return () => {
      unsubApproved();
      unsubMine();
    };
  }, [profile.uid]);

  const filteredGallery = useMemo(() => {
    if (galleryFilter === 'all') return approvedProofs;
    return approvedProofs.filter((p) => (p.proofKind || 'withdrawal') === galleryFilter);
  }, [approvedProofs, galleryFilter]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPreparingImg(true);
    try {
      const prepared = await prepareCommunityProofImage(file);
      setPreparedImage(prepared);
    } catch (err) {
      setPreparedImage(null);
      onNotify('error', err instanceof Error ? err.message : 'Erreur de lecture du fichier.');
    } finally {
      setPreparingImg(false);
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!preparedImage) {
      onNotify('error', 'Veuillez importer la capture d’écran justificative.');
      return;
    }

    if (submitKind === 'withdrawal') {
      const tx = withdrawalTxs.find((t) => t.id === selectedTxId);
      if (!tx) {
        onNotify('error', 'Veuillez sélectionner une opération de retrait.');
        return;
      }
      setSubmitting(true);
      try {
        await submitCommunityProof({
          profile,
          proofKind: 'withdrawal',
          withdrawalTx: tx,
          preparedImage,
          caption,
          runAiPreAudit: false,
        });
        setPreparedImage(null);
        setCaption('');
        setSubTab('gallery');
        onNotify(
          'success',
          'Capture de retrait envoyée. Visible dans la Communauté après validation de Larson.'
        );
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Échec de l’envoi de la capture.');
      } finally {
        setSubmitting(false);
      }
    } else {
      const contract = contracts.find((c) => c.id === selectedContractId);
      if (!contract) {
        onNotify('error', 'Veuillez sélectionner un contrat d’investissement.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await submitCommunityProof({
          profile,
          proofKind: 'investment',
          investmentContract: contract,
          preparedImage,
          caption,
          runAiPreAudit: true,
        });
        setPreparedImage(null);
        setCaption('');
        setSubTab('gallery');
        onNotify(
          'success',
          res.aiWarning
            ? `Preuve d’investissement envoyée (validation manuelle requise : ${res.aiWarning})`
            : 'Preuve d’investissement pré-analysée par l’IA et transmise à Larson pour validation finale.'
        );
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Échec de l’envoi de la preuve.');
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget || reporting) return;
    setReporting(true);
    try {
      await reportCommunityProof({
        proofId: reportTarget.id,
        reporterUid: profile.uid,
        reporterName: profile.displayName,
        reason: reportReason,
        details: reportDetails,
      });
      setReportTarget(null);
      setReportDetails('');
      onNotify('success', 'Signalement transmis à l’équipe de modération. Merci.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Impossible d’envoyer le signalement.');
    } finally {
      setReporting(false);
    }
  };

  const selectedTx = withdrawalTxs.find((t) => t.id === selectedTxId) ?? null;
  const selectedContract = contracts.find((c) => c.id === selectedContractId) ?? null;

  return (
    <div className="space-y-6">
      <div className="relative rounded-2xl overflow-hidden border border-white/10 min-h-[160px] flex items-end bg-[#0B152A]">
        {!bannerFailed && (
          <img
            src={COMMUNITY_BANNER_IMAGE_URL}
            alt="Communauté des investisseurs KoraCapital"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-50"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#050B18]/95 via-[#050B18]/80 to-[#050B18]/40" />
        <div className="relative z-10 p-6 w-full flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-semibold text-[#E6B949]">
              Preuves de retraits &amp; d’investissements du staff
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight font-display">
              Communauté KoraCapital
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Consultez les retraits et les preuves d’investissement des responsables validées par pré-analyse IA et modération finale de Larson.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#070E1F]/90 border border-white/15 rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => setSubTab('gallery')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'gallery'
                  ? 'bg-[#E6B949] text-[#081124]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Galerie ({approvedProofs.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('submit')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'submit'
                  ? 'bg-[#E6B949] text-[#081124]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Partager une preuve
            </button>
          </div>
        </div>
      </div>

      {subTab === 'gallery' ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `Toutes (${approvedProofs.length})` },
                {
                  id: 'withdrawal',
                  label: `Retraits (${approvedProofs.filter((p) => (p.proofKind || 'withdrawal') === 'withdrawal').length})`,
                },
                {
                  id: 'investment',
                  label: `Preuves d’investissement (${approvedProofs.filter((p) => p.proofKind === 'investment').length})`,
                },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setGalleryFilter(f.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                  galleryFilter === f.id
                    ? 'bg-[#E6B949] text-[#081124]'
                    : 'bg-[#0B152A] border border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-80 rounded-2xl bg-[#0B152A] border border-white/10 animate-pulse"
                />
              ))}
            </div>
          ) : filteredGallery.length === 0 ? (
            <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-10 text-center space-y-3">
              <Users className="w-8 h-8 text-[#E6B949] mx-auto" />
              <h3 className="text-base font-bold text-white">
                Aucune capture validée dans cette catégorie
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Dès qu’un membre ou responsable publie une preuve vérifiée par Larson, elle apparaît ici avec des informations personnelles masquées.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('submit')}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] text-xs font-bold cursor-pointer"
              >
                Partager une capture
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredGallery.map((proof) => {
                const country = getCountryByCode(proof.countryCode);
                const operator = MOBILE_OPERATORS[proof.operator];
                const isInvestment = proof.proofKind === 'investment';
                const aiMeta = proof.aiAudit ? aiVerdictLabel(proof.aiAudit.verdict) : null;
                return (
                  <article
                    key={proof.id}
                    className="bg-[#0B152A] border border-white/10 rounded-2xl overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxProof(proof)}
                      className="block w-full h-56 bg-[#070E1F] overflow-hidden cursor-pointer relative group"
                    >
                      <img
                        src={proof.imageDataUrl}
                        alt={`Preuve de ${proof.displayNameShort}`}
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                      />
                    </button>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-white truncate">
                            {proof.displayNameShort}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {isInvestment ? 'Investissement vérifié' : 'Retrait vérifié'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {country.name} · {isInvestment ? proof.planName || 'Contrat actif' : `${operator?.name || proof.operator} · ${proof.maskedPhone}`}
                        </p>
                        <p className="text-lg font-extrabold text-[#E6B949] font-mono tabular-nums pt-1">
                          {formatFCFA(proof.amountNet)} {isInvestment ? 'investis' : 'net'}
                        </p>
                        {aiMeta && (
                          <p className="text-[11px] text-slate-400">
                            Pré-analyse IA :{' '}
                            <span className={`font-semibold ${aiMeta.tone}`}>
                              {aiMeta.text}
                            </span>
                          </p>
                        )}
                        {proof.caption && (
                          <p className="text-xs text-slate-300 leading-relaxed">{proof.caption}</p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-400 font-mono">
                          {new Date(proof.createdAtMs).toLocaleDateString('fr-FR', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                        {proof.userId !== profile.uid && (
                          <button
                            type="button"
                            onClick={() => {
                              setReportTarget(proof);
                              setReportReason('edited_image');
                              setReportDetails('');
                            }}
                            className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
                          >
                            <Flag className="w-3.5 h-3.5" />
                            <span>Signaler</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {myProofs.length > 0 && (
            <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-5 lg:p-6 space-y-3">
              <h3 className="text-base font-bold text-white">Mes soumissions</h3>
              <div className="divide-y divide-white/10">
                {myProofs.map((p) => {
                  const aiMeta = p.aiAudit ? aiVerdictLabel(p.aiAudit.verdict) : null;
                  return (
                    <div
                      key={p.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-white">
                          {p.proofKind === 'investment' ? 'Investissement' : 'Retrait'} ·{' '}
                          <span className="font-mono">{p.reference}</span> ·{' '}
                          <span className="font-mono tabular-nums text-[#E6B949]">
                            {formatFCFA(p.amountNet)}
                          </span>
                        </p>
                        {aiMeta && (
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Pré-analyse IA : <span className={`font-semibold ${aiMeta.tone}`}>{aiMeta.text}</span>
                          </p>
                        )}
                        {p.moderationNote && (
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Note modération : {p.moderationNote}
                          </p>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold ${
                          p.status === 'approved'
                            ? 'text-emerald-400'
                            : p.status === 'rejected'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {p.status === 'pending_review' && <Clock className="w-3.5 h-3.5" />}
                        {p.status === 'approved' && <CheckCircle2 className="w-3.5 h-3.5" />}
                        <span>
                          {p.status === 'approved'
                            ? 'Publiée'
                            : p.status === 'rejected'
                            ? 'Refusée'
                            : 'En attente de validation'}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) => void handleSubmitProof(e)}
            className="lg:col-span-7 bg-[#0B152A] border border-white/10 rounded-2xl p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  Soumettre une preuve communautaire
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Les preuves d’investissement reçoivent une pré-analyse IA puis une validation finale par Larson.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#070E1F] border border-white/10 rounded-xl">
                <button
                  type="button"
                  onClick={() => setSubmitKind('withdrawal')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    submitKind === 'withdrawal' ? 'bg-[#7C3AED] text-white' : 'text-slate-400'
                  }`}
                >
                  Retrait
                </button>
                <button
                  type="button"
                  onClick={() => setSubmitKind('investment')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    submitKind === 'investment' ? 'bg-[#E6B949] text-[#081124]' : 'text-slate-400'
                  }`}
                >
                  Investissement
                </button>
              </div>
            </div>

            {submitKind === 'withdrawal' && withdrawalTxs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/20 p-5 text-xs text-slate-300">
                Vous devez d’abord disposer d’au moins un retrait enregistré pour partager une capture de retrait.
              </div>
            ) : submitKind === 'investment' && contracts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/20 p-5 text-xs text-slate-300">
                Vous devez d’abord activer au moins un contrat d’investissement pour publier une preuve d’investissement.
              </div>
            ) : (
              <>
                {submitKind === 'withdrawal' ? (
                  <div className="space-y-1.5">
                    <label htmlFor="proof-tx" className="text-xs font-medium text-slate-300 block">
                      Retrait associé
                    </label>
                    <select
                      id="proof-tx"
                      value={selectedTxId}
                      onChange={(e) => setSelectedTxId(e.target.value)}
                      className="w-full bg-[#070E1F] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#E6B949]"
                    >
                      {withdrawalTxs.map((tx) => (
                        <option key={tx.id} value={tx.id}>
                          {tx.reference} · {formatFCFA(tx.amountNet)} net ({new Date(tx.createdAtMs).toLocaleDateString('fr-FR')})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label htmlFor="proof-contract" className="text-xs font-medium text-slate-300 block">
                      Contrat d’investissement associé
                    </label>
                    <select
                      id="proof-contract"
                      value={selectedContractId}
                      onChange={(e) => setSelectedContractId(e.target.value)}
                      className="w-full bg-[#070E1F] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#E6B949]"
                    >
                      {contracts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.planName} · {formatFCFA(c.amount)} ({c.durationDays} j)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="proof-file" className="text-xs font-medium text-slate-300 block">
                    Capture d’écran (JPG, PNG ou WebP)
                  </label>
                  <label
                    htmlFor="proof-file"
                    className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/25 bg-[#070E1F] hover:border-[#E6B949]/60 p-6 cursor-pointer transition-colors"
                  >
                    <ImagePlus className="w-6 h-6 text-[#E6B949]" />
                    <span className="text-xs font-semibold text-white">
                      {preparingImg
                        ? 'Optimisation et protection de la vie privée...'
                        : preparedImage
                        ? 'Image prête · Cliquez pour changer'
                        : 'Sélectionner votre capture d’écran'}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Masquez vos données sensibles avant l’envoi
                    </span>
                    <input
                      id="proof-file"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => void handleFileChange(e)}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="proof-caption" className="text-xs font-medium text-slate-300 block">
                    Commentaire court (optionnel)
                  </label>
                  <textarea
                    id="proof-caption"
                    rows={3}
                    maxLength={240}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder={
                      submitKind === 'investment'
                        ? 'Ex. Preuve de ma souscription active en tant que responsable KoraCapital.'
                        : 'Ex. Retrait reçu rapidement via mon opérateur Mobile Money.'
                    }
                    className="w-full bg-[#070E1F] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#E6B949]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || preparingImg || !preparedImage}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {submitting
                      ? submitKind === 'investment'
                        ? 'Pré-analyse IA et envoi...'
                        : 'Envoi en cours...'
                      : 'Envoyer pour validation'}
                  </span>
                </button>
              </>
            )}
          </form>

          <div className="lg:col-span-5 bg-[#0B152A] border border-white/10 rounded-2xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-white">Aperçu public masqué</h3>
            <div className="rounded-xl border border-white/10 bg-[#070E1F] overflow-hidden">
              <div className="h-44 bg-[#040914] flex items-center justify-center overflow-hidden">
                {preparedImage ? (
                  <img
                    src={preparedImage.dataUrl}
                    alt="Aperçu de la capture"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-xs text-slate-500">Aucune image sélectionnée</span>
                )}
              </div>
              <div className="p-4 space-y-1">
                <p className="text-xs font-bold text-white">
                  {maskDisplayNameForCommunity(profile.displayName)}
                </p>
                <p className="text-[11px] text-slate-400">
                  {getCountryByCode(profile.countryCode).name} ·{' '}
                  {submitKind === 'investment'
                    ? selectedContract?.planName || 'Contrat actif'
                    : maskPhoneNumber(selectedTx?.phoneNumber || profile.phoneNumber)}
                </p>
                <p className="text-base font-extrabold text-[#E6B949] font-mono tabular-nums pt-1">
                  {submitKind === 'investment'
                    ? selectedContract
                      ? `${formatFCFA(selectedContract.amount)} investis`
                      : '—'
                    : selectedTx
                    ? `${formatFCFA(selectedTx.amountNet)} net`
                    : '—'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {lightboxProof && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-3xl w-full bg-[#0B152A] border border-white/15 rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-white">{lightboxProof.displayNameShort}</p>
                <p className="text-[11px] text-slate-400 font-mono">
                  {formatFCFA(lightboxProof.amountNet)}{' '}
                  {lightboxProof.proofKind === 'investment' ? 'investis' : 'net'} ·{' '}
                  {lightboxProof.reference}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxProof(null)}
                aria-label="Fermer"
                className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-[#040914] max-h-[75vh] overflow-auto flex items-center justify-center p-4">
              <img
                src={lightboxProof.imageDataUrl}
                alt={`Capture de ${lightboxProof.displayNameShort}`}
                className="max-w-full max-h-[68vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleReportSubmit(e)}
            className="max-w-md w-full bg-[#0B152A] border border-white/15 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Signaler cette publication</h3>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Preuve de <strong className="text-white">{reportTarget.displayNameShort}</strong> (Réf.{' '}
              <span className="font-mono">{reportTarget.reference}</span>).
            </p>
            <div className="space-y-1.5">
              <label htmlFor="rep-reason" className="text-xs font-medium text-slate-300 block">
                Motif du signalement
              </label>
              <select
                id="rep-reason"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value as CommunityReportReason)}
                className="w-full bg-[#070E1F] border border-white/15 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#E6B949]"
              >
                {REPORT_REASONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rep-details" className="text-xs font-medium text-slate-300 block">
                Précisions (optionnel)
              </label>
              <textarea
                id="rep-details"
                rows={3}
                maxLength={400}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Décrivez brièvement ce qui vous semble suspect..."
                className="w-full bg-[#070E1F] border border-white/15 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#E6B949]"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="px-4 py-2 rounded-xl border border-white/15 text-xs font-semibold text-slate-300 hover:bg-white/5 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={reporting}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
              >
                {reporting ? 'Envoi...' : 'Confirmer le signalement'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
