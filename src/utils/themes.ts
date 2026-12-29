export type AppThemeMode = 'light' | 'dark';

export type AppThemeFamilyId =
  | 'pine'
  | 'royal'
  | 'parchment'
  | 'midnight'
  | 'graphite'
  | 'burgundy'
  | 'ocean'
  | 'olive';

export type AppThemeId =
  | 'day'
  | 'dusk'
  | 'royal'
  | 'royal-dusk'
  | 'parchment'
  | 'parchment-dusk'
  | 'midnight-day'
  | 'midnight'
  | 'graphite'
  | 'graphite-dusk'
  | 'burgundy'
  | 'burgundy-dusk'
  | 'ocean'
  | 'ocean-dusk'
  | 'olive'
  | 'olive-dusk';

export interface AppThemeSwatches {
  canvas: string;
  sidebar: string;
  accent: string;
  surface: string;
}

export interface AppThemeOption {
  id: AppThemeId;
  familyId: AppThemeFamilyId;
  name: string;
  mode: AppThemeMode;
  description: string;
  swatches: AppThemeSwatches;
}

export interface AppThemeFamily {
  id: AppThemeFamilyId;
  name: string;
  description: string;
  dayId: AppThemeId;
  duskId: AppThemeId;
}

export const APP_THEME_FAMILIES: AppThemeFamily[] = [
  {
    id: 'pine',
    name: 'Pine Ledger',
    description: 'Low-glare sage paper with deep botanical pine accents',
    dayId: 'day',
    duskId: 'dusk',
  },
  {
    id: 'royal',
    name: 'DepEd Royal',
    description: 'Institutional navy sidebar with crisp blue-tinted paper',
    dayId: 'royal',
    duskId: 'royal-dusk',
  },
  {
    id: 'parchment',
    name: 'Warm Parchment',
    description: 'Soft cream sepia tones with rich espresso contrast',
    dayId: 'parchment',
    duskId: 'parchment-dusk',
  },
  {
    id: 'midnight',
    name: 'Midnight Indigo',
    description: 'Cool slate-indigo neutrals with balanced cobalt highlights',
    dayId: 'midnight-day',
    duskId: 'midnight',
  },
  {
    id: 'graphite',
    name: 'Minimal Graphite',
    description: 'Clean neutral stone canvas with charcoal steel sidebar',
    dayId: 'graphite',
    duskId: 'graphite-dusk',
  },
  {
    id: 'burgundy',
    name: 'Burgundy Archive',
    description: 'Classic ledger oxblood paired with warm ivory surfaces',
    dayId: 'burgundy',
    duskId: 'burgundy-dusk',
  },
  {
    id: 'ocean',
    name: 'Coastal Slate',
    description: 'Calm harbor teal-blue with muted driftwood neutrals',
    dayId: 'ocean',
    duskId: 'ocean-dusk',
  },
  {
    id: 'olive',
    name: 'Olive Studio',
    description: 'Muted moss accents with soft stone-linen paper',
    dayId: 'olive',
    duskId: 'olive-dusk',
  },
];

export const APP_THEMES: AppThemeOption[] = [
  {
    id: 'day',
    familyId: 'pine',
    name: 'Pine Ledger',
    mode: 'light',
    description: 'Low-glare sage paper with deep pine sidebar',
    swatches: {
      canvas: '#ebf0eb',
      sidebar: '#1a2c25',
      accent: '#265c4b',
      surface: '#f9fbf8',
    },
  },
  {
    id: 'dusk',
    familyId: 'pine',
    name: 'Pine Ledger',
    mode: 'dark',
    description: 'Calm dark botanical theme for night work',
    swatches: {
      canvas: '#111916',
      sidebar: '#0c1310',
      accent: '#4e9d82',
      surface: '#18231e',
    },
  },
  {
    id: 'royal',
    familyId: 'royal',
    name: 'DepEd Royal',
    mode: 'light',
    description: 'Clean blue-tinted paper with navy sidebar',
    swatches: {
      canvas: '#ebf0f7',
      sidebar: '#132743',
      accent: '#1d4f91',
      surface: '#f8fafd',
    },
  },
  {
    id: 'royal-dusk',
    familyId: 'royal',
    name: 'DepEd Royal',
    mode: 'dark',
    description: 'Deep navy slate with legible cerulean highlights',
    swatches: {
      canvas: '#0f1624',
      sidebar: '#090e18',
      accent: '#5d8fd1',
      surface: '#162033',
    },
  },
  {
    id: 'parchment',
    familyId: 'parchment',
    name: 'Warm Parchment',
    mode: 'light',
    description: 'Soft cream sepia with espresso sidebar',
    swatches: {
      canvas: '#f4efe6',
      sidebar: '#33261d',
      accent: '#9a5b25',
      surface: '#fbf8f3',
    },
  },
  {
    id: 'parchment-dusk',
    familyId: 'parchment',
    name: 'Warm Parchment',
    mode: 'dark',
    description: 'Warm espresso dark mode with soft amber highlights',
    swatches: {
      canvas: '#181410',
      sidebar: '#100d0a',
      accent: '#cf9155',
      surface: '#221c16',
    },
  },
  {
    id: 'midnight-day',
    familyId: 'midnight',
    name: 'Midnight Indigo',
    mode: 'light',
    description: 'Cool periwinkle paper with deep indigo sidebar',
    swatches: {
      canvas: '#edf0f8',
      sidebar: '#1b213a',
      accent: '#3f55a8',
      surface: '#f9fafe',
    },
  },
  {
    id: 'midnight',
    familyId: 'midnight',
    name: 'Midnight Indigo',
    mode: 'dark',
    description: 'Soft slate-indigo dark mode with cool cobalt accents',
    swatches: {
      canvas: '#111421',
      sidebar: '#0b0d17',
      accent: '#6c84de',
      surface: '#191d2e',
    },
  },
  {
    id: 'graphite',
    familyId: 'graphite',
    name: 'Minimal Graphite',
    mode: 'light',
    description: 'Crisp neutral workspace with charcoal sidebar',
    swatches: {
      canvas: '#eef0f2',
      sidebar: '#20242a',
      accent: '#334557',
      surface: '#ffffff',
    },
  },
  {
    id: 'graphite-dusk',
    familyId: 'graphite',
    name: 'Minimal Graphite',
    mode: 'dark',
    description: 'Quiet charcoal dark workspace with cool steel accents',
    swatches: {
      canvas: '#141619',
      sidebar: '#0d0f11',
      accent: '#7d96ae',
      surface: '#1d2025',
    },
  },
  {
    id: 'burgundy',
    familyId: 'burgundy',
    name: 'Burgundy Archive',
    mode: 'light',
    description: 'Warm ivory paper with classic oxblood ledger sidebar',
    swatches: {
      canvas: '#f4eeee',
      sidebar: '#3a1c22',
      accent: '#7f2f3f',
      surface: '#fcf9f9',
    },
  },
  {
    id: 'burgundy-dusk',
    familyId: 'burgundy',
    name: 'Burgundy Archive',
    mode: 'dark',
    description: 'Muted velvet plum-charcoal with soft rosewood accents',
    swatches: {
      canvas: '#1a1214',
      sidebar: '#120b0d',
      accent: '#c96e7e',
      surface: '#24191c',
    },
  },
  {
    id: 'ocean',
    familyId: 'ocean',
    name: 'Coastal Slate',
    mode: 'light',
    description: 'Airy sea-mist canvas with deep harbor teal sidebar',
    swatches: {
      canvas: '#ecf3f4',
      sidebar: '#162e36',
      accent: '#1d6678',
      surface: '#f7fbfb',
    },
  },
  {
    id: 'ocean-dusk',
    familyId: 'ocean',
    name: 'Coastal Slate',
    mode: 'dark',
    description: 'Deep marine dusk with crisp coastal teal accents',
    swatches: {
      canvas: '#10191c',
      sidebar: '#0a1114',
      accent: '#56a3b5',
      surface: '#172429',
    },
  },
  {
    id: 'olive',
    familyId: 'olive',
    name: 'Olive Studio',
    mode: 'light',
    description: 'Stone-linen paper with muted olive-moss sidebar',
    swatches: {
      canvas: '#f0f2ea',
      sidebar: '#272d1f',
      accent: '#556b2f',
      surface: '#fafbf7',
    },
  },
  {
    id: 'olive-dusk',
    familyId: 'olive',
    name: 'Olive Studio',
    mode: 'dark',
    description: 'Warm woodland olive dusk with soft lichen accents',
    swatches: {
      canvas: '#141711',
      sidebar: '#0d0f0b',
      accent: '#8faa5d',
      surface: '#1c2118',
    },
  },
];

const VALID_THEME_IDS = new Set<AppThemeId>(APP_THEMES.map((t) => t.id));

export function normalizeThemeId(raw: string | null | undefined): AppThemeId {
  if (raw && VALID_THEME_IDS.has(raw as AppThemeId)) {
    return raw as AppThemeId;
  }
  return 'day';
}

export function getThemeOption(id: AppThemeId): AppThemeOption {
  return APP_THEMES.find((t) => t.id === id) || APP_THEMES[0];
}

export function getThemeFamily(id: AppThemeId): AppThemeFamily {
  const opt = getThemeOption(id);
  return APP_THEME_FAMILIES.find((f) => f.id === opt.familyId) || APP_THEME_FAMILIES[0];
}

export function getThemeIdForFamilyAndMode(
  familyId: AppThemeFamilyId,
  mode: AppThemeMode
): AppThemeId {
  const fam = APP_THEME_FAMILIES.find((f) => f.id === familyId) || APP_THEME_FAMILIES[0];
  return mode === 'dark' ? fam.duskId : fam.dayId;
}

export function switchThemeMode(currentId: AppThemeId, mode: AppThemeMode): AppThemeId {
  const fam = getThemeFamily(currentId);
  return mode === 'dark' ? fam.duskId : fam.dayId;
}

export function isDarkTheme(id: AppThemeId): boolean {
  return getThemeOption(id).mode === 'dark';
}
