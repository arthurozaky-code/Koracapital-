import bannerVision from '../assets/images/kora_banner_vision_hd_1798713614532.jpg';
import bannerCemac from '../assets/images/market_trading_ultra_hd_1798713613692.jpg';
import bannerCommunity from '../assets/images/community_trust_ultra_hd_1798713614320.jpg';
import newsKribi from '../assets/images/news_kribi_beach_1798407842645.webp';
import newsLoango from '../assets/images/news_loango_gabon_1798407842468.webp';
import newsCity from '../assets/images/news_cemac_city_1798407842512.webp';
import { auth } from '../firebase';
import { NewsArticle, NewsImageKey } from '../types/kora';
import { apiUrl } from '../utils/apiUrl';

export const NEWS_IMAGE_MAP: Record<NewsImageKey, string> = {
  kribi: newsKribi,
  loango: newsLoango,
  city: newsCity,
  cemac: bannerCemac,
  vision: bannerVision,
  community: bannerCommunity,
};

export const KORA_BANNER_IMAGES = {
  vision: bannerVision,
  cemac: bannerCemac,
  community: bannerCommunity,
};

export interface NewsFeedResponse {
  articles: NewsArticle[];
  generatedAt: string | null;
  source: 'ai' | 'empty';
  generating?: boolean;
}

async function getAuthHeaders(): Promise<HeadersInit> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Veuillez vous connecter pour consulter les actualités.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchLatestNews(): Promise<NewsFeedResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch(apiUrl('/api/news/latest'), { method: 'GET', headers });
  const json = (await res.json().catch(() => ({}))) as Partial<NewsFeedResponse> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(json.error || 'Impossible de charger les actualités.');
  }
  return {
    articles: Array.isArray(json.articles) ? json.articles : [],
    generatedAt: json.generatedAt ?? null,
    source: json.source === 'ai' ? 'ai' : 'empty',
    generating: Boolean(json.generating),
  };
}

// Admin-only manual refresh endpoint (verified zakylarson6@gmail.com)
export async function generateFreshNews(): Promise<NewsFeedResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch(apiUrl('/api/news/generate'), { method: 'POST', headers });
  const json = (await res.json().catch(() => ({}))) as Partial<NewsFeedResponse> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(
      json.error || 'La génération des actualités est temporairement indisponible.'
    );
  }
  return {
    articles: Array.isArray(json.articles) ? json.articles : [],
    generatedAt: json.generatedAt ?? new Date().toISOString(),
    source: 'ai',
    generating: false,
  };
}
