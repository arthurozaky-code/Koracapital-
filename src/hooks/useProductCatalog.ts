import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getCachedProducts,
  listManagedProducts,
  subscribeProductCatalog,
  type ManagedInvestmentProduct,
} from '../services/productCatalogService';

export function useProductCatalog(): {
  allProducts: ManagedInvestmentProduct[];
  activeProducts: ManagedInvestmentProduct[];
  loading: boolean;
  refresh: (force?: boolean) => Promise<void>;
} {
  const [allProducts, setAllProducts] = useState<ManagedInvestmentProduct[]>(() =>
    getCachedProducts()
  );
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const next = await listManagedProducts({ force });
      setAllProducts(next);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeProductCatalog((next) => {
      setAllProducts(next);
    });
    void refresh(false);
    return unsubscribe;
  }, [refresh]);

  const activeProducts = useMemo(() => {
    const active = allProducts.filter((p) => p.active);
    return active.length > 0 ? active : allProducts;
  }, [allProducts]);

  return { allProducts, activeProducts, loading, refresh };
}
