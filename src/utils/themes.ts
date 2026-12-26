export type AppThemeId =
  | 'day'
  | 'dusk'
  | 'royal'
  | 'parchment'
  | 'midnight'
  | 'graphite';

export interface AppThemeOption {
  id: AppThemeId;
  name: string;
  mode: 'light' | 'dark';
  description: string;
  swatches: {
    canvas: string;
    sidebar: string;
    accent: string;
    surface: string;
  };
}

export const APP_THEMES: AppThemeOption[] = [
  {
    id: 'day',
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
    name: 'Forest Dusk',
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
    id: 'parchment',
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
    id: 'midnight',
    name: 'Midnight Indigo',
    mode: 'dark',
    description: 'Soft slate-indigo dark mode with cool accents',
    swatches: {
      canvas: '#111421',
      sidebar: '#0b0d17',
      accent: '#637be0',
      surface: '#191d2e',
    },
  },
  {
    id: 'graphite',
    name: 'Minimal Graphite',
    mode: 'light',
    description: 'Crisp neutral workspace with charcoal sidebar',
    swatches: {
      canvas: '#eef0f2',
      sidebar: '#20242a',
      accent: '#374b5e',
      surface: '#ffffff',
    },
  },
];

export function normalizeThemeId(raw: string | null | undefined): AppThemeId {
  if (
    raw === 'day' ||
    raw === 'dusk' ||
    raw === 'royal' ||
    raw === 'parchment' ||
    raw === 'midnight' ||
    raw === 'graphite'
  ) {
    return raw;
  }
  return 'day';
}

export function getThemeOption(id: AppThemeId): AppThemeOption {
  return APP_THEMES.find((t) => t.id === id) || APP_THEMES[0];
}

export function isDarkTheme(id: AppThemeId): boolean {
  return getThemeOption(id).mode === 'dark';
}
