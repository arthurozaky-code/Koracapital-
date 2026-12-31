import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { INVESTMENT_PLANS } from '../constants/koraData';
import type { InvestmentPlan } from '../types/kora';

export interface ManagedInvestmentProduct {
  id: string;
  name: string;
  sector: string;
  tagline: string;
  amount: number;
  dailyGain: number;
  durationDays: number;
  totalReturn: number;
  dailyRatePercent: number;
  imageUrl: string;
  riskLabel: string;
  audience: string;
  active: boolean;
  isBuiltin: boolean;
  updatedAtMs?: number;
}

const PRODUCT_ID_RE = /^[a-z0-9][a-z0-9_-]{2,31}$/;

export function validateManagedProductInput(input: {
  id: string;
  name: string;
  sector: string;
  tagline: string;
  amount: number;
  dailyGain: number;
  durationDays: number;
  imageUrl: string;
  riskLabel: string;
  audience: string;
  active: boolean;
}): Omit<ManagedInvestmentProduct, 'isBuiltin' | 'updatedAtMs'> {
  const id = input.id.trim().toLowerCase();
  if (!PRODUCT_ID_RE.test(id)) {
    throw new Error('ID produit invalide (3–32 caractères : lettres minuscules, chiffres, _ ou -).');
  }
  const name = input.name.trim().slice(0, 48);
  const sector = input.sector.trim().slice(0, 80);
  const tagline = input.tagline.trim().slice(0, 140);
  const riskLabel = input.riskLabel.trim().slice(0, 40) || 'Modéré';
  const audience = input.audience.trim().slice(0, 60) || 'Investisseurs';
  const imageUrl = input.imageUrl.trim().slice(0, 260) || '/src/assets/images/product_starter_solar_1797398390542.webp';
  if (!name || !sector) {
    throw new Error('Le nom et le secteur du produit sont obligatoires.');
  }

  const amount = Math.round(Number(input.amount));
  const dailyGain = Math.round(Number(input.dailyGain));
  const durationDays = Math.round(Number(input.durationDays));

  if (!Number.isSafeInteger(amount) || amount < 1000 || amount > 10_000_000) {
    throw new Error('Le montant d’investissement doit être compris entre 1 000 et 10 000 000 FCFA.');
  }
  if (!Number.isSafeInteger(dailyGain) || dailyGain < 10 || dailyGain > 1_000_000) {
    throw new Error('Le gain journalier doit être compris entre 10 et 1 000 000 FCFA.');
  }
  if (!Number.isSafeInteger(durationDays) || durationDays < 30 || durationDays > 365) {
    throw new Error('La durée du contrat doit être comprise entre 30 et 365 jours.');
  }

  const totalReturn = dailyGain * durationDays;
  if (totalReturn <= amount) {
    throw new Error('Le rendement total (gain/jour × durée) doit être strictement supérieur au capital investi.');
  }
  if (totalReturn > amount * 4) {
    throw new Error('Le rendement total ne peut pas dépasser 4× le capital investi (garde-fou de solvabilité).');
  }

  const dailyRatePercent = Math.round((dailyGain / amount) * 10000) / 100;

  return {
    id,
    name,
    sector,
    tagline,
    amount,
    dailyGain,
    durationDays,
    totalReturn,
    dailyRatePercent,
    imageUrl,
    riskLabel,
    audience,
    active: Boolean(input.active),
  };
}

export function mergeProductCatalog(
  builtins: InvestmentPlan[],
  overrides: Array<Partial<ManagedInvestmentProduct> & { id: string }>
): ManagedInvestmentProduct[] {
  const byId = new Map<string, ManagedInvestmentProduct>();
  for (const b of builtins) {
    byId.set(b.id, {
      ...b,
      active: true,
      isBuiltin: true,
    });
  }
  for (const o of overrides) {
    if (!o.id || !PRODUCT_ID_RE.test(o.id)) continue;
    const prev = byId.get(o.id);
    if (prev) {
      byId.set(o.id, {
        ...prev,
        ...o,
        id: prev.id,
        isBuiltin: true,
        active: o.active !== undefined ? Boolean(o.active) : prev.active,
      });
    } else if (
      typeof o.name === 'string' &&
      typeof o.amount === 'number' &&
      typeof o.dailyGain === 'number' &&
      typeof o.durationDays === 'number'
    ) {
      byId.set(o.id, {
        id: o.id,
        name: o.name,
        sector: String(o.sector || 'Diversifié'),
        tagline: String(o.tagline || ''),
        amount: o.amount,
        dailyGain: o.dailyGain,
        durationDays: o.durationDays,
        totalReturn: o.totalReturn ?? o.dailyGain * o.durationDays,
        dailyRatePercent: o.dailyRatePercent ?? Math.round((o.dailyGain / o.amount) * 10000) / 100,
        imageUrl: String(o.imageUrl || '/src/assets/images/product_starter_solar_1797398390542.webp'),
        riskLabel: String(o.riskLabel || 'Modéré'),
        audience: String(o.audience || 'Investisseurs'),
        active: o.active !== undefined ? Boolean(o.active) : true,
        isBuiltin: false,
        updatedAtMs: typeof o.updatedAtMs === 'number' ? o.updatedAtMs : undefined,
      });
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.amount - b.amount);
}

const CATALOG_CACHE_TTL_MS = 60_000;
let cachedProducts: ManagedInvestmentProduct[] | null = null;
let cachedAtMs = 0;
let inflightPromise: Promise<ManagedInvestmentProduct[]> | null = null;
const catalogListeners = new Set<(products: ManagedInvestmentProduct[]) => void>();

export function getCachedProducts(): ManagedInvestmentProduct[] {
  return cachedProducts ?? mergeProductCatalog(INVESTMENT_PLANS, []);
}

export function subscribeProductCatalog(
  listener: (products: ManagedInvestmentProduct[]) => void
): () => void {
  catalogListeners.add(listener);
  return () => {
    catalogListeners.delete(listener);
  };
}

function setCachedProducts(next: ManagedInvestmentProduct[]): void {
  cachedProducts = next;
  cachedAtMs = Date.now();
  for (const listener of catalogListeners) {
    try {
      listener(next);
    } catch {
      // Ignore individual subscriber errors
    }
  }
}

export function invalidateProductCatalogCache(): void {
  cachedAtMs = 0;
}

export async function listManagedProducts(options?: {
  force?: boolean;
}): Promise<ManagedInvestmentProduct[]> {
  const force = Boolean(options?.force);
  if (!force && cachedProducts && Date.now() - cachedAtMs < CATALOG_CACHE_TTL_MS) {
    return cachedProducts;
  }
  if (!force && inflightPromise) {
    return inflightPromise;
  }

  inflightPromise = (async () => {
    try {
      const snap = await getDocs(query(collection(db, 'investmentProducts'), limit(50)));
      const overrides = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Partial<ManagedInvestmentProduct>),
      }));
      const merged = mergeProductCatalog(INVESTMENT_PLANS, overrides);
      setCachedProducts(merged);
      return merged;
    } catch {
      const fallback = mergeProductCatalog(INVESTMENT_PLANS, []);
      if (!cachedProducts) {
        setCachedProducts(fallback);
      }
      return cachedProducts ?? fallback;
    } finally {
      inflightPromise = null;
    }
  })();

  return inflightPromise;
}

export async function saveManagedProduct(input: {
  id: string;
  name: string;
  sector: string;
  tagline: string;
  amount: number;
  dailyGain: number;
  durationDays: number;
  imageUrl: string;
  riskLabel: string;
  audience: string;
  active: boolean;
}): Promise<ManagedInvestmentProduct> {
  const clean = validateManagedProductInput(input);
  const nowMs = Date.now();
  try {
    await setDoc(doc(db, 'investmentProducts', clean.id), {
      ...clean,
      updatedAtMs: nowMs,
      updatedAt: serverTimestamp(),
    });
    const saved: ManagedInvestmentProduct = {
      ...clean,
      isBuiltin: INVESTMENT_PLANS.some((p) => p.id === clean.id),
      updatedAtMs: nowMs,
    };
    const nextList = mergeProductCatalog(
      INVESTMENT_PLANS,
      [
        ...(cachedProducts ?? [])
          .filter((p) => p.id !== saved.id && (!p.isBuiltin || p.updatedAtMs !== undefined || !p.active))
          .map((p) => ({ ...p })),
        saved,
      ]
    );
    setCachedProducts(nextList);
    return saved;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `investmentProducts/${clean.id}`);
  }
}

export async function deleteCustomProduct(productId: string): Promise<void> {
  if (INVESTMENT_PLANS.some((p) => p.id === productId)) {
    throw new Error('Les 6 formules officielles intégrées ne peuvent pas être supprimées (désactivez-les à la place).');
  }
  try {
    await deleteDoc(doc(db, 'investmentProducts', productId));
    if (cachedProducts) {
      setCachedProducts(cachedProducts.filter((p) => p.id !== productId));
    } else {
      invalidateProductCatalogCache();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `investmentProducts/${productId}`);
  }
}
