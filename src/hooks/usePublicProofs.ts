import { useCallback, useEffect, useState } from 'react';
import { fetchPublicVerifiedProofs } from '../services/communityService';
import { PublicVerifiedProof } from '../types/kora';

interface UsePublicProofsResult {
  proofs: PublicVerifiedProof[];
  loading: boolean;
  refresh: () => Promise<void>;
}

const SOFT_REFRESH_INTERVAL_MS = 90_000;

export function usePublicProofs(maxCount = 24): UsePublicProofsResult {
  const [proofs, setProofs] = useState<PublicVerifiedProof[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const load = useCallback(async () => {
    try {
      const items = await fetchPublicVerifiedProofs(maxCount);
      setProofs(items);
    } catch {
      // Keep last known verified list silently; never fabricate placeholder records.
    } finally {
      setLoading(false);
    }
  }, [maxCount]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      if (!active) return;
      await load();
    };
    void run();

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void run();
      }
    }, SOFT_REFRESH_INTERVAL_MS);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [load]);

  return { proofs, loading, refresh: load };
}
