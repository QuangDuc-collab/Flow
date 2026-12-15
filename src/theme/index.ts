import { Platform, StyleSheet, TextStyle } from 'react-native';

export const C = {
  bg: '#05060A',
  bgElev: '#0A0C12',
  card: '#0E1118',
  card2: '#131722',
  border: 'rgba(255,255,255,0.08)',
  borderStrong: 'rgba(255,255,255,0.14)',
  text: '#ECEEF4',
  textDim: '#9298AA',
  textFaint: '#5B6175',
  blue: '#4C8DFF',
  blueSoft: 'rgba(76,141,255,0.14)',
  violet: '#9B7BFF',
  violetSoft: 'rgba(155,123,255,0.14)',
  cyan: '#5CE1E6',
  green: '#3DDC97',
  greenSoft: 'rgba(61,220,151,0.14)',
  amber: '#FFB547',
  amberSoft: 'rgba(255,181,71,0.14)',
  red: '#FF6B7A',
  redSoft: 'rgba(255,107,122,0.14)',
  ice: '#8FD3FF',
};

export const GRADIENT = [C.blue, C.violet] as const;

export const R = { sm: 10, md: 14, lg: 20, xl: 28 };

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export const T = StyleSheet.create({
  h1: { color: C.text, fontSize: 30, fontWeight: '700', letterSpacing: -0.6 },
  h2: { color: C.text, fontSize: 22, fontWeight: '700', letterSpacing: -0.4 },
  h3: { color: C.text, fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  body: { color: C.text, fontSize: 16, lineHeight: 23 },
  dim: { color: C.textDim, fontSize: 14, lineHeight: 20 },
  small: { color: C.textDim, fontSize: 12.5 },
  label: { color: C.textFaint, fontSize: 11, fontWeight: '600', letterSpacing: 1.2, textTransform: 'uppercase' },
  mono: { fontFamily: mono, color: C.text, fontVariant: ['tabular-nums'] } as TextStyle,
  num: { color: C.text, fontVariant: ['tabular-nums'], fontWeight: '300', letterSpacing: -1 } as TextStyle,
});

export const monoFont = mono;
