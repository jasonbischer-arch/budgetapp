import '@/global.css';

export const Colors = {
  light: {
    text: '#16202E',
    textSecondary: '#5F6B7A',
    textMuted: '#9AA3AF',
    background: '#F5F4F1',
    card: '#FFFFFF',
    cardAlt: '#FAF8F5',
    border: '#ECE9E3',
    primary: '#0E9F6E',
    primaryText: '#FFFFFF',
    primarySoft: '#E2F5EC',
    // Highlight cards.
    hero: '#1E2235',
    heroText: '#FFFFFF',
    heroMuted: '#D6F5E8',
    // Gradients for highlight cards (balances, plan, net worth).
    gradMoney: ['#22C38E', '#0E9F6E', '#0A7C6B'],
    gradPlan: ['#5B5BF0', '#7C3AED', '#DB2777'],
    gradWorth: ['#0EA5E9', '#6366F1', '#8B5CF6'],
    // One hue for magnitude bars.
    bar: '#6366F1',
    accent: '#3B82F6',
    saveColor: '#10B981',
    billColor: '#6366F1',
    spend: '#0EA5E9',
    track: '#EFECE7',
    positive: '#16A34A',
    negative: '#DC2626',
    warning: '#C2410C',
    warningSoft: '#FFF4E5',
    shadow: 'rgba(22, 32, 46, 0.06)',
  },
  dark: {
    text: '#F3F4F6',
    textSecondary: '#A7AFBC',
    textMuted: '#6B7380',
    background: '#0D1015',
    card: '#171B22',
    cardAlt: '#1D222B',
    border: '#262C36',
    primary: '#34D399',
    primaryText: '#05291C',
    primarySoft: '#11342A',
    hero: '#1E2235',
    heroText: '#FFFFFF',
    heroMuted: '#CDEFE1',
    gradMoney: ['#119467', '#0B7A63', '#0A5C55'],
    gradPlan: ['#4F46E5', '#7C3AED', '#BE185D'],
    gradWorth: ['#0284C7', '#4F46E5', '#7C3AED'],
    bar: '#818CF8',
    accent: '#60A5FA',
    saveColor: '#34D399',
    billColor: '#818CF8',
    spend: '#38BDF8',
    track: '#262C36',
    positive: '#4ADE80',
    negative: '#F87171',
    warning: '#FBBF24',
    warningSoft: '#3A2A10',
    shadow: 'rgba(0, 0, 0, 0.4)',
  },
} as const;

export type Palette = {
  [K in keyof typeof Colors.light]: (typeof Colors.light)[K] extends readonly string[] ? readonly string[] : string;
};

export const Spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const Radius = { sm: 10, md: 14, lg: 20, pill: 999 } as const;
export const MaxContentWidth = 760;
