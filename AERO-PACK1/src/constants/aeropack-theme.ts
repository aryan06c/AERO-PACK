export const AeroColors = {
  // Primary OLED Dark & Orange Theme (centralized)
  background: '#080A0B',
  secondaryBackground: '#111518',
  card: '#151B1F',
  elevatedCard: '#1C2429',
  cardElevated: '#1C2429',

  orange: '#FF7A18',
  orangeBright: '#FF963D',
  orangeLight: '#FFB36B',
  orangeMuted: 'rgba(255, 122, 24, 0.16)',
  orangeBorder: 'rgba(255, 122, 24, 0.42)',

  textPrimary: '#F5F5F5',
  textSecondary: '#A6ADB2',
  textMuted: '#727B81',

  success: '#39C77A',
  successMuted: 'rgba(57, 199, 122, 0.16)',
  warning: '#FFC247',
  warningMuted: 'rgba(255, 194, 71, 0.16)',
  danger: '#FF4545',
  dangerMuted: 'rgba(255, 69, 69, 0.18)',

  info: '#54B7FF',
  infoMuted: 'rgba(84, 183, 255, 0.16)',

  divider: '#293137',
  border: '#293137',

  // Aliases kept for seamless component compatibility
  neonGreen: '#FF7A18',
  neonGreenMuted: 'rgba(255, 122, 24, 0.16)',
  emergencyRed: '#FF4545',
  emergencyRedMuted: 'rgba(255, 69, 69, 0.18)',
  navigationBlue: '#FF963D',
  navigationBlueMuted: 'rgba(255, 150, 61, 0.16)',
  warningAmber: '#FFC247',
  warningAmberMuted: 'rgba(255, 194, 71, 0.16)',
} as const;

export const AeroRadius = {
  xs: 8,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  pill: 999,
} as const;

export const AeroSpacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
} as const;
