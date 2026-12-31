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
  MessageSquare,
  Send,
  ShieldCheck,
  Trash2,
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
  createCommunityPost,
  deleteCommunityPost,
  prepareCommunityProofImage,
  PreparedProofImage,
  reportCommunityPost,
  reportCommunityProof,
  submitCommunityProof,
  validateCommunityPostContent,
} from '../../services/communityService';
import {
  CommunityPost,
  CommunityPostCategory,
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
  initialSubTab?: 'discussions' | 'gallery' | 'submit';
  initialSubmitKind?: CommunityProofKind;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const POST_CATEGORIES: Array<{ id: CommunityPostCategory; label: string; color: string }> = [
  { id: 'discussion', label: 'Discussion', color: 'text-[#1E40AF]' },
  { id: 'experience', label: 'Expérience', color: 'text-emerald-700' },
  { id: 'question', label: 'Question', color: 'text-[#1E40AF]' },
  { id: 'conseil', label: 'Conseil', color: 'text-violet-700' },
];

const REPORT_REASONS: Array<{ id: CommunityReportReason; label: string }> = [
  { id: 'edited_image', label: 'Image modifiée ou retouchée' },
  { id: 'duplicate', label: 'Capture dupliquée ou déjà vue' },
  { id: 'wrong_amount', label: 'Montant incohérent' },
  { id: 'privacy_leak', label: 'Information personnelle visible' },
  { id: 'other', label: 'Autre motif' },
];

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof (val as { toMillis?: unknown }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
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
  if (verdict === 'coherent') return { text: 'Cohérent', tone: 'text-emerald-700' };
  if (verdict === 'suspicious') return { text: 'Suspect', tone: 'text-rose-700' };
  return { text: 'À vérifier', tone: 'text-amber-800' };
}

export const CommunitySection: React.FC<CommunitySectionProps> = ({
  profile,
  transactions,
  contracts,
  initialSubTab = 'discussions',
  initialSubmitKind = 'withdrawal',
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'discussions' | 'gallery' | 'submit'>(initialSubTab);
  const [galleryFilter, setGalleryFilter] = useState<'all' | CommunityProofKind>('all');
  const [submitKind, setSubmitKind] = useState<CommunityProofKind>(initialSubmitKind);

  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [postsLoading, setPostsLoading] = useState(true);
  const [postCategory, setPostCategory] = useState<CommunityPostCategory>('discussion');
  const [postText, setPostText] = useState('');
  const [posting, setPosting] = useState(false);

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
  const [testimonialQuote, setTestimonialQuote] = useState('');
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

    const qPosts = query(collection(db, 'communityPosts'), limit(60));
    const unsubPosts = onSnapshot(
      qPosts,
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              authorUid: String(data.authorUid || ''),
              authorDisplayName: String(data.authorDisplayName || 'Membre'),
              countryCode: (data.countryCode || 'CM') as CommunityPost['countryCode'],
              category: (data.category || 'discussion') as CommunityPostCategory,
              content: String(data.content || ''),
              status: (data.status === 'hidden' ? 'hidden' : 'published') as CommunityPost['status'],
              reportCount: Number(data.reportCount || 0),
              createdAtMs: toMillis(data.createdAt),
              updatedAtMs: toMillis(data.updatedAt),
            };
          })
          .filter((p) => p.status === 'published');
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setPosts(list);
        setPostsLoading(false);
      },
      () => {
        setPostsLoading(false);
      }
    );

    return () => {
      unsubApproved();
      unsubMine();
      unsubPosts();
    };
  }, [profile.uid]);

  const livePostSafety = useMemo(
    () => (postText.trim().length > 0 ? validateCommunityPostContent(postText) : null),
    [postText]
  );

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (posting) return;
    setPosting(true);
    try {
      await createCommunityPost({
        profile,
        category: postCategory,
        content: postText,
      });
      setPostText('');
      onNotify('success', 'Message publié directement dans la communauté.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Publication impossible.');
    } finally {
      setPosting(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await deleteCommunityPost(postId);
      onNotify('success', 'Message supprimé.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Suppression impossible.');
    }
  };

  const handleReportPost = async (postId: string) => {
    try {
      await reportCommunityPost({
        postId,
        reporterUid: profile.uid,
        reporterName: profile.displayName,
      });
      onNotify('success', 'Message signalé à l’équipe de modération.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Signalement impossible.');
    }
  };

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
          testimonialQuote,
          runAiPreAudit: false,
        });
        setPreparedImage(null);
        setCaption('');
        setTestimonialQuote('');
        setSubTab('gallery');
        onNotify(
          'success',
          'Capture de retrait envoyée. Visible dans la Communauté après validation.'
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
          testimonialQuote,
          runAiPreAudit: true,
        });
        setPreparedImage(null);
        setCaption('');
        setTestimonialQuote('');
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
      <div className="relative rounded-2xl overflow-hidden border border-[#E2E8F0] min-h-[168px] flex items-end bg-[#0F172A]">
        {!bannerFailed && (
          <img
            src={COMMUNITY_BANNER_IMAGE_URL}
            alt="Communauté des investisseurs KoraCapital"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/92 via-[#0F172A]/75 to-[#0F172A]/35" />
        <div className="relative z-10 p-6 w-full flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-semibold text-blue-200">
              Preuves de retraits &amp; d’investissements du staff
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight font-display">
              Communauté KoraCapital
            </h2>
            <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
              Consultez les retraits et les preuves d’investissement des responsables validées par pré-analyse IA et modération finale de Larson.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#FFFFFF]/95 border border-[#E2E8F0] rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => setSubTab('discussions')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'discussions'
                  ? 'bg-[#1E40AF] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Discussions ({posts.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('gallery')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'gallery'
                  ? 'bg-[#1E40AF] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Preuves ({approvedProofs.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('submit')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'submit'
                  ? 'bg-[#1E40AF] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Partager une preuve
            </button>
          </div>
        </div>
      </div>

      {subTab === 'discussions' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Message Composer */}
          <form
            onSubmit={(e) => void handleCreatePost(e)}
            className="xl:col-span-5 bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 lg:p-6 space-y-4 xl:sticky xl:top-24"
          >
            <div className="space-y-1">
              <h3 className="text-base font-bold text-[#0F172A]">Écrire un message</h3>
              <p className="text-xs text-[#64748B]">
                Publication directe après contrôle automatique de sécurité (sans liens externes ni coordonnées personnelles).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {POST_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setPostCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    postCategory === cat.id
                      ? 'bg-[#1E40AF] text-white'
                      : 'bg-[#FFFFFF] border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <textarea
                rows={4}
                maxLength={800}
                value={postText}
                onChange={(e) => setPostText(e.target.value)}
                placeholder="Partagez votre expérience, posez une question ou échangez un conseil avec la communauté..."
                className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-4 py-3 text-sm text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE] resize-none"
              />
              <div className="flex items-center justify-between gap-2 text-[11px]">
                {livePostSafety && !livePostSafety.valid ? (
                  <span className="text-rose-700">{livePostSafety.reason}</span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Identité masquée ({maskDisplayNameForCommunity(profile.displayName)})</span>
                  </span>
                )}
                <span className="font-mono text-[#64748B] shrink-0">
                  {postText.length} / 800
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={posting || (livePostSafety !== null && !livePostSafety.valid) || postText.trim().length < 5}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{posting ? 'Publication...' : 'Publier dans la communauté'}</span>
            </button>
          </form>

          {/* Real-Time Discussion Feed */}
          <div className="xl:col-span-7 space-y-3">
            {postsLoading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-28 rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] animate-pulse"
                />
              ))
            ) : posts.length === 0 ? (
              <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-10 text-center space-y-2">
                <MessageSquare className="w-8 h-8 text-[#1E40AF] mx-auto" />
                <h3 className="text-base font-bold text-[#0F172A]">
                  Ouvrez la discussion
                </h3>
                <p className="text-xs text-[#64748B] max-w-md mx-auto">
                  Aucun message publié pour le moment. Écrivez le premier partage de la communauté !
                </p>
              </div>
            ) : (
              posts.map((post) => {
                const catMeta =
                  POST_CATEGORIES.find((c) => c.id === post.category) || POST_CATEGORIES[0];
                const country = getCountryByCode(post.countryCode);
                const isMine = post.authorUid === profile.uid;
                return (
                  <article
                    key={post.id}
                    className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-[#0F172A]">{post.authorDisplayName}</span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className={`font-semibold ${catMeta.color}`}>{catMeta.label}</span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="text-[#64748B]">{country.name}</span>
                        </div>
                        <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {new Date(post.createdAtMs).toLocaleString('fr-FR', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>

                      {isMine ? (
                        <button
                          type="button"
                          onClick={() => void handleDeletePost(post.id)}
                          aria-label="Supprimer mon message"
                          className="inline-flex items-center gap-1 text-[11px] text-[#64748B] hover:text-rose-700 transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Supprimer</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleReportPost(post.id)}
                          aria-label="Signaler ce message"
                          className="inline-flex items-center gap-1 text-[11px] text-[#64748B] hover:text-rose-700 transition-colors cursor-pointer shrink-0"
                        >
                          <Flag className="w-3.5 h-3.5" />
                          <span>Signaler</span>
                        </button>
                      )}
                    </div>

                    <p className="text-sm text-[#1E293B] leading-relaxed whitespace-pre-line break-words">
                      {post.content}
                    </p>
                  </article>
                );
              })
            )}
          </div>
        </div>
      ) : subTab === 'gallery' ? (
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
                    ? 'bg-[#1E40AF] text-white'
                    : 'bg-[#FFFFFF] border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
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
                  className="h-80 rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] animate-pulse"
                />
              ))}
            </div>
          ) : filteredGallery.length === 0 ? (
            <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-10 text-center space-y-3">
              <Users className="w-8 h-8 text-[#1E40AF] mx-auto" />
              <h3 className="text-base font-bold text-[#0F172A]">
                Aucune capture validée dans cette catégorie
              </h3>
              <p className="text-xs text-[#64748B] max-w-md mx-auto">
                Dès qu’un membre ou responsable publie une preuve vérifiée par Larson, elle apparaît ici avec des informations personnelles masquées.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('submit')}
                className="px-4 py-2 rounded-xl bg-[#1E40AF] text-white text-xs font-bold cursor-pointer"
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
                    className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxProof(proof)}
                      className="block w-full h-56 bg-[#FFFFFF] overflow-hidden cursor-pointer relative group"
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
                          <span className="font-bold text-[#0F172A] truncate">
                            {proof.displayNameShort}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {isInvestment ? 'Investissement vérifié' : 'Retrait vérifié'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#64748B]">
                          {country.name} · {isInvestment ? proof.planName || 'Contrat actif' : `${operator?.name || proof.operator} · ${proof.maskedPhone}`}
                        </p>
                        <p className="text-lg font-extrabold text-[#1E40AF] font-mono tabular-nums pt-1">
                          {formatFCFA(proof.amountNet)} {isInvestment ? 'investis' : 'net'}
                        </p>
                        {aiMeta && (
                          <p className="text-[11px] text-[#64748B]">
                            Pré-analyse IA :{' '}
                            <span className={`font-semibold ${aiMeta.tone}`}>
                              {aiMeta.text}
                            </span>
                          </p>
                        )}
                        {proof.caption && (
                          <p className="text-xs text-[#475569] leading-relaxed">{proof.caption}</p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-[#64748B] font-mono">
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
                            className="inline-flex items-center gap-1 text-[#64748B] hover:text-rose-700 transition-colors cursor-pointer"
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
            <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 lg:p-6 space-y-3">
              <h3 className="text-base font-bold text-[#0F172A]">Mes soumissions</h3>
              <div className="divide-y divide-[#E2E8F0]">
                {myProofs.map((p) => {
                  const aiMeta = p.aiAudit ? aiVerdictLabel(p.aiAudit.verdict) : null;
                  return (
                    <div
                      key={p.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0F172A]">
                          {p.proofKind === 'investment' ? 'Investissement' : 'Retrait'} ·{' '}
                          <span className="font-mono">{p.reference}</span> ·{' '}
                          <span className="font-mono tabular-nums text-[#1E40AF]">
                            {formatFCFA(p.amountNet)}
                          </span>
                        </p>
                        {aiMeta && (
                          <p className="text-[11px] text-[#64748B] mt-0.5">
                            Pré-analyse IA : <span className={`font-semibold ${aiMeta.tone}`}>{aiMeta.text}</span>
                          </p>
                        )}
                        {p.moderationNote && (
                          <p className="text-[11px] text-[#64748B] mt-0.5">
                            Note modération : {p.moderationNote}
                          </p>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold ${
                          p.status === 'approved'
                            ? 'text-emerald-700'
                            : p.status === 'rejected'
                            ? 'text-rose-700'
                            : 'text-amber-800'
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
            className="lg:col-span-7 bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#0F172A]">
                  Soumettre une preuve communautaire
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Les preuves d’investissement reçoivent une pré-analyse IA puis une validation finale par Larson.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl">
                <button
                  type="button"
                  onClick={() => setSubmitKind('withdrawal')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    submitKind === 'withdrawal' ? 'bg-[#7C3AED] text-[#0F172A]' : 'text-[#64748B]'
                  }`}
                >
                  Retrait
                </button>
                <button
                  type="button"
                  onClick={() => setSubmitKind('investment')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    submitKind === 'investment' ? 'bg-[#1E40AF] text-white' : 'text-[#64748B]'
                  }`}
                >
                  Investissement
                </button>
              </div>
            </div>

            {submitKind === 'withdrawal' && withdrawalTxs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#CBD5E1] p-5 text-xs text-[#475569]">
                Vous devez d’abord disposer d’au moins un retrait enregistré pour partager une capture de retrait.
              </div>
            ) : submitKind === 'investment' && contracts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#CBD5E1] p-5 text-xs text-[#475569]">
                Vous devez d’abord activer au moins un contrat d’investissement pour publier une preuve d’investissement.
              </div>
            ) : (
              <>
                {submitKind === 'withdrawal' ? (
                  <div className="space-y-1.5">
                    <label htmlFor="proof-tx" className="text-xs font-medium text-[#475569] block">
                      Retrait associé
                    </label>
                    <select
                      id="proof-tx"
                      value={selectedTxId}
                      onChange={(e) => setSelectedTxId(e.target.value)}
                      className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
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
                    <label htmlFor="proof-contract" className="text-xs font-medium text-[#475569] block">
                      Contrat d’investissement associé
                    </label>
                    <select
                      id="proof-contract"
                      value={selectedContractId}
                      onChange={(e) => setSelectedContractId(e.target.value)}
                      className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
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
                  <label htmlFor="proof-file" className="text-xs font-medium text-[#475569] block">
                    Capture d’écran (JPG, PNG ou WebP)
                  </label>
                  <label
                    htmlFor="proof-file"
                    className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#CBD5E1] bg-[#FFFFFF] hover:border-[#BFDBFE] p-6 cursor-pointer transition-colors"
                  >
                    <ImagePlus className="w-6 h-6 text-[#1E40AF]" />
                    <span className="text-xs font-semibold text-[#0F172A]">
                      {preparingImg
                        ? 'Optimisation et protection de la vie privée...'
                        : preparedImage
                        ? 'Image prête · Cliquez pour changer'
                        : 'Sélectionner votre capture d’écran'}
                    </span>
                    <span className="text-[11px] text-[#64748B]">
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
                  <label htmlFor="proof-caption" className="text-xs font-medium text-[#475569] block">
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
                    className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="proof-testimonial" className="text-xs font-medium text-[#475569] block">
                    Témoignage public pour les invités (optionnel · 220 car. max)
                  </label>
                  <textarea
                    id="proof-testimonial"
                    rows={2}
                    maxLength={220}
                    value={testimonialQuote}
                    onChange={(e) => setTestimonialQuote(e.target.value)}
                    placeholder="Ex. Premier retrait reçu sans souci via Orange Money. Plateforme claire et sérieuse."
                    className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
                  />
                  <p className="text-[11px] text-[#64748B]">
                    Affiché de manière anonymisée sur la page d’accueil uniquement après approbation.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={submitting || preparingImg || !preparedImage}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1E40AF] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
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

          <div className="lg:col-span-5 bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-[#0F172A]">Aperçu public masqué</h3>
            <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] overflow-hidden">
              <div className="h-44 bg-[#F8FAFC] flex items-center justify-center overflow-hidden">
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
                <p className="text-xs font-bold text-[#0F172A]">
                  {maskDisplayNameForCommunity(profile.displayName)}
                </p>
                <p className="text-[11px] text-[#64748B]">
                  {getCountryByCode(profile.countryCode).name} ·{' '}
                  {submitKind === 'investment'
                    ? selectedContract?.planName || 'Contrat actif'
                    : maskPhoneNumber(selectedTx?.phoneNumber || profile.phoneNumber)}
                </p>
                <p className="text-base font-extrabold text-[#1E40AF] font-mono tabular-nums pt-1">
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
          <div className="max-w-3xl w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-[#0F172A]">{lightboxProof.displayNameShort}</p>
                <p className="text-[11px] text-[#64748B] font-mono">
                  {formatFCFA(lightboxProof.amountNet)}{' '}
                  {lightboxProof.proofKind === 'investment' ? 'investis' : 'net'} ·{' '}
                  {lightboxProof.reference}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxProof(null)}
                aria-label="Fermer"
                className="p-1.5 rounded-lg text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-[#F8FAFC] max-h-[75dvh] overflow-auto flex items-center justify-center p-4">
              <img
                src={lightboxProof.imageDataUrl}
                alt={`Capture de ${lightboxProof.displayNameShort}`}
                className="max-w-full max-h-[65dvh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleReportSubmit(e)}
            className="max-w-md w-full max-h-[92dvh] overflow-y-auto bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 sm:p-6 space-y-4 my-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F172A]">Signaler cette publication</h3>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="p-1 rounded-lg text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#64748B]">
              Preuve de <strong className="text-[#0F172A]">{reportTarget.displayNameShort}</strong> (Réf.{' '}
              <span className="font-mono">{reportTarget.reference}</span>).
            </p>
            <div className="space-y-1.5">
              <label htmlFor="rep-reason" className="text-xs font-medium text-[#475569] block">
                Motif du signalement
              </label>
              <select
                id="rep-reason"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value as CommunityReportReason)}
                className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
              >
                {REPORT_REASONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rep-details" className="text-xs font-medium text-[#475569] block">
                Précisions (optionnel)
              </label>
              <textarea
                id="rep-details"
                rows={3}
                maxLength={400}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Décrivez brièvement ce qui vous semble suspect..."
                className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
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
