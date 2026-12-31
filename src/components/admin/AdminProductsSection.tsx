import React, { useEffect, useState } from 'react';
import { PackagePlus, Pencil, Power, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  deleteCustomProduct,
  listManagedProducts,
  saveManagedProduct,
  type ManagedInvestmentProduct,
} from '../../services/productCatalogService';

function fmtFcfa(val: number): string {
  return `${Math.round(val).toLocaleString('fr-FR')} FCFA`;
}

const DEFAULT_FORM = {
  id: '',
  name: '',
  sector: 'Énergie & Infrastructures',
  tagline: '',
  amount: 50000,
  dailyGain: 750,
  durationDays: 100,
  imageUrl: '/src/assets/images/product_horizon_logistics_1797398390561.webp',
  riskLabel: 'Modéré',
  audience: 'Investisseurs actifs',
  active: true,
};

export const AdminProductsSection: React.FC = () => {
  const [products, setProducts] = useState<ManagedInvestmentProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...DEFAULT_FORM });
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadProducts = async () => {
    setLoading(true);
    try {
      const list = await listManagedProducts({ force: true });
      setProducts(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProducts();
  }, []);

  const computedTotal = Math.round(Number(form.dailyGain || 0)) * Math.round(Number(form.durationDays || 0));
  const computedRate =
    Number(form.amount) > 0 ? (Number(form.dailyGain || 0) / Number(form.amount)) * 100 : 0;

  const startEdit = (product: ManagedInvestmentProduct) => {
    setEditingId(product.id);
    setForm({
      id: product.id,
      name: product.name,
      sector: product.sector,
      tagline: product.tagline,
      amount: product.amount,
      dailyGain: product.dailyGain,
      durationDays: product.durationDays,
      imageUrl: product.imageUrl,
      riskLabel: product.riskLabel,
      audience: product.audience,
      active: product.active,
    });
    setFeedback(null);
  };

  const resetForm = () => {
    setEditingId(null);
    setForm({ ...DEFAULT_FORM });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await saveManagedProduct(form);
      await loadProducts();
      setFeedback({
        kind: 'ok',
        text: editingId ? `Produit « ${form.name} » mis à jour.` : `Nouveau produit « ${form.name} » enregistré.`,
      });
      resetForm();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Impossible d’enregistrer le produit.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (product: ManagedInvestmentProduct) => {
    setSaving(true);
    setFeedback(null);
    try {
      await saveManagedProduct({ ...product, active: !product.active });
      await loadProducts();
      setFeedback({
        kind: 'ok',
        text: `${product.name} est désormais ${!product.active ? 'actif' : 'masqué'}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Mise à jour impossible.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (product: ManagedInvestmentProduct) => {
    if (product.isBuiltin) return;
    setSaving(true);
    setFeedback(null);
    try {
      await deleteCustomProduct(product.id);
      await loadProducts();
      if (editingId === product.id) resetForm();
      setFeedback({ kind: 'ok', text: `Produit personnalisé « ${product.name} » supprimé.` });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Suppression impossible.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] flex items-center gap-2">
            <PackagePlus className="w-5 h-5 text-[#1E40AF]" />
            Catalogue Produits d’Investissement
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Gérez les formules officielles, leurs rendements journaliers et leur disponibilité (plafond de solvabilité : 4× capital).
          </p>
        </div>
        {editingId && (
          <button
            type="button"
            onClick={resetForm}
            className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-xs text-[#475569] hover:bg-[#F8FAFC]"
          >
            Nouveau produit
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl px-4 py-3 text-xs border ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {feedback.kind === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[#E2E8F0] bg-[#0D1320]/90 p-5 space-y-4"
      >
        <div className="text-sm font-semibold text-[#0F172A]">
          {editingId ? `Modifier le produit : ${editingId}` : 'Créer un nouveau palier d’investissement'}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="space-y-1 text-xs">
            <span className="text-[#64748B]">Identifiant unique (slug)</span>
            <input
              type="text"
              required
              disabled={Boolean(editingId)}
              value={form.id}
              onChange={(e) => setForm((f) => ({ ...f, id: e.target.value.toLowerCase() }))}
              placeholder="ex: diamant_100k"
              className="w-full rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[#0F172A] disabled:opacity-60"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-[#64748B]">Nom affiché</span>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Ex: Diamant Solidaire"
              className="w-full rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[#0F172A]"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-[#64748B]">Secteur</span>
            <input
              type="text"
              required
              value={form.sector}
              onChange={(e) => setForm((f) => ({ ...f, sector: e.target.value }))}
              className="w-full rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[#0F172A]"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-[#64748B]">Capital requis (FCFA)</span>
            <input
              type="number"
              required
              min={1000}
              max={10000000}
              value={form.amount}
              onChange={(e) => setForm((f) => ({ ...f, amount: Number(e.target.value) }))}
              className="w-full rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[#0F172A] tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-[#64748B]">Gain journalier (FCFA / 24h)</span>
            <input
              type="number"
              required
              min={10}
              max={1000000}
              value={form.dailyGain}
              onChange={(e) => setForm((f) => ({ ...f, dailyGain: Number(e.target.value) }))}
              className="w-full rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[#0F172A] tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-[#64748B]">Durée du contrat (jours)</span>
            <input
              type="number"
              required
              min={30}
              max={365}
              value={form.durationDays}
              onChange={(e) => setForm((f) => ({ ...f, durationDays: Number(e.target.value) }))}
              className="w-full rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[#0F172A] tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs md:col-span-2">
            <span className="text-[#64748B]">Accroche commerciale</span>
            <input
              type="text"
              value={form.tagline}
              onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))}
              placeholder="Description courte orientée investisseur"
              className="w-full rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[#0F172A]"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-[#64748B]">Profil de risque</span>
            <input
              type="text"
              value={form.riskLabel}
              onChange={(e) => setForm((f) => ({ ...f, riskLabel: e.target.value }))}
              className="w-full rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[#0F172A]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#E2E8F0] text-xs">
          <div className="text-[#475569] tabular-nums">
            Rendement total estimé : <strong className="text-[#1E40AF]">{fmtFcfa(computedTotal)}</strong> · Taux journalier :{' '}
            <strong className="text-emerald-700">{computedRate.toFixed(2)} % / j</strong>
          </div>
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-[#475569] cursor-pointer">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
                className="accent-[#1E40AF]"
              />
              Actif immédiatement
            </label>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#1E40AF] text-white font-semibold hover:brightness-110 disabled:opacity-50"
            >
              {saving ? 'Enregistrement...' : editingId ? 'Enregistrer les modifications' : 'Créer le produit'}
            </button>
          </div>
        </div>
      </form>

      <div className="rounded-2xl border border-[#E2E8F0] bg-[#0D1320]/90 overflow-hidden">
        <div className="px-5 py-3 border-b border-[#E2E8F0] text-xs font-semibold text-[#475569] uppercase tracking-wider">
          Produits configurés ({products.length})
        </div>
        {loading ? (
          <div className="p-6 text-xs text-[#64748B]">Chargement du catalogue...</div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {products.map((p) => (
              <div key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F8FAFC]">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#0F172A]">{p.name}</span>
                    <span className="text-[11px] font-mono text-[#64748B]">{p.id}</span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        p.active
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-600/20 text-[#64748B]'
                      }`}
                    >
                      {p.active ? 'Actif' : 'Masqué'}
                    </span>
                    {p.isBuiltin && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#1E40AF]">
                        Officiel
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#64748B] tabular-nums">
                    {fmtFcfa(p.amount)} · +{fmtFcfa(p.dailyGain)}/j · {p.durationDays} j · Total{' '}
                    <span className="text-[#1E293B]">{fmtFcfa(p.totalReturn)}</span> ({p.dailyRatePercent.toFixed(2)} %/j)
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => startEdit(p)}
                    className="p-2 rounded-lg border border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC]"
                    title="Modifier"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(p)}
                    disabled={saving}
                    className="p-2 rounded-lg border border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC] disabled:opacity-50"
                    title={p.active ? 'Masquer' : 'Activer'}
                  >
                    <Power className="w-3.5 h-3.5" />
                  </button>
                  {!p.isBuiltin && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(p)}
                      disabled={saving}
                      className="p-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                      title="Supprimer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
