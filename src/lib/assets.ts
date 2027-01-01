import type { FreeFireMap } from './types';

export const ASSETS = {
  heroArena: '/src/assets/images/hero_esports_arena_1798794781303.jpg',
  emblem: '/src/assets/images/gh_leagues_emblem_1798794782501.jpg',
  maps: {
    Bermuda: '/src/assets/images/banner_bermuda_1798794781860.jpg',
    Purgatory: '/src/assets/images/banner_purgatory_1798794781923.jpg',
    Kalahari: '/src/assets/images/banner_kalahari_1798794782199.jpg',
    Alpine: '/src/assets/images/banner_purgatory_1798794781923.jpg',
    NeXTerra: '/src/assets/images/banner_nexterra_1798794781694.jpg',
  } as Record<FreeFireMap, string>,
};

export function getTournamentBanner(bannerUrl?: string, maps?: FreeFireMap[]): string {
  if (bannerUrl && (bannerUrl.startsWith('/') || bannerUrl.startsWith('https://'))) {
    return bannerUrl;
  }
  const firstMap = maps?.[0] || 'Bermuda';
  return ASSETS.maps[firstMap] || ASSETS.heroArena;
}
