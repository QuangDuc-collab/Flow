import React, { ReactNode, useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { SymbolView } from 'expo-symbols';
import type { SFSymbol } from 'sf-symbols-typescript';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { C, R, T } from '../theme';

export function Icon({ name, size = 18, color = C.text, weight = 'medium' }: { name: SFSymbol; size?: number; color?: string; weight?: 'regular' | 'medium' | 'semibold' | 'bold' }) {
  return (
    <SymbolView
      name={name}
      size={size}
      tintColor={color}
      weight={weight}
      style={{ width: size, height: size }}
      fallback={<View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: color }} />}
    />
  );
}

export function Screen({ children, scroll = true, padded = true, footer }: { children: ReactNode; scroll?: boolean; padded?: boolean; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const content = padded ? { paddingHorizontal: 18 } : null;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[content, { paddingBottom: insets.bottom + 40 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, content]}>{children}</View>
      )}
      {footer}
    </View>
  );
}

export function Header({ title, right, subtitle }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View style={s.header}>
      <Pressable hitSlop={12} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={s.iconBtn}>
        <Icon name="chevron.left" size={16} />
      </Pressable>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text style={T.h3} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={T.small} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={{ minWidth: 36, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}

export function Card({ children, style, glow }: { children: ReactNode; style?: StyleProp<ViewStyle>; glow?: boolean }) {
  return <View style={[s.card, glow && s.glow, style]}>{children}</View>;
}

export function Gradient({ radius = R.md, opacity = 1, id = 'g' }: { radius?: number; opacity?: number; id?: string }) {
  return (
    <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={C.blue} stopOpacity={opacity} />
          <Stop offset="1" stopColor={C.violet} stopOpacity={opacity} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" rx={radius} ry={radius} fill={`url(#${id})`} />
    </Svg>
  );
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  loading,
  disabled,
  style,
  small,
}: {
  title: string;
  onPress?: () => void;
  variant?: BtnVariant;
  icon?: SFSymbol;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const color = variant === 'primary' ? '#fff' : variant === 'danger' ? C.red : variant === 'ghost' ? C.textDim : C.text;
  return (
    <Pressable
      disabled={disabled || loading}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress?.();
      }}
      style={({ pressed }) => [
        s.btn,
        small && s.btnSmall,
        variant === 'secondary' && s.btnSecondary,
        variant === 'danger' && { borderWidth: StyleSheet.hairlineWidth, borderColor: C.red, backgroundColor: C.redSoft },
        (disabled || loading) && { opacity: 0.45 },
        pressed && { opacity: 0.8, transform: [{ scale: 0.985 }] },
        style,
      ]}
    >
      {variant === 'primary' ? <Gradient radius={small ? 10 : R.md} /> : null}
      {loading ? <ActivityIndicator color={color} /> : icon ? <Icon name={icon} size={small ? 14 : 16} color={color} weight="semibold" /> : null}
      <Text style={[s.btnText, small && { fontSize: 14 }, { color }]}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({ name, onPress, active, size = 40, label }: { name: SFSymbol; onPress?: () => void; active?: boolean; size?: number; label?: string }) {
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress?.();
      }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        s.iconBtnLg,
        { width: size, height: size, borderRadius: size / 2 },
        active && { backgroundColor: C.blueSoft, borderColor: C.blue },
        pressed && { opacity: 0.7 },
      ]}
    >
      <Icon name={name} size={size * 0.42} color={active ? C.blue : C.text} />
    </Pressable>
  );
}

export function Pill({ text, color = C.textDim, bg = 'rgba(255,255,255,0.05)', icon }: { text: string; color?: string; bg?: string; icon?: SFSymbol }) {
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      {icon ? <Icon name={icon} size={11} color={color} /> : null}
      <Text style={{ color, fontSize: 12, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

export function Ring({ size = 120, stroke = 10, progress, children, track = 'rgba(255,255,255,0.07)' }: { size?: number; stroke?: number; progress: number; children?: ReactNode; track?: string }) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const anim = useRef(new Animated.Value(progress)).current;
  const [p, setP] = React.useState(progress);
  useEffect(() => {
    const id = anim.addListener(({ value }) => setP(value));
    Animated.timing(anim, { toValue: progress, duration: 700, useNativeDriver: false }).start();
    return () => anim.removeListener(id);
  }, [progress, anim]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={C.blue} />
            <Stop offset="1" stopColor={C.violet} />
          </LinearGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="url(#ring)"
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={circ * (1 - Math.max(0, Math.min(1, p)))}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

export function FadeIn({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 420, delay, useNativeDriver: true }).start();
  }, [v, delay]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

export function SectionLabel({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 26, marginBottom: 10 }}>
      <Text style={T.label}>{children}</Text>
      {right}
    </View>
  );
}

export function Empty({ icon, title, text }: { icon: SFSymbol; title: string; text?: string }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 28, gap: 8 }}>
      <Icon name={icon} size={28} color={C.textFaint} />
      <Text style={T.h3}>{title}</Text>
      {text ? <Text style={[T.dim, { textAlign: 'center' }]}>{text}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 10 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  iconBtnLg: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderStrong,
  },
  card: {
    backgroundColor: C.card,
    borderRadius: R.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    padding: 16,
  },
  glow: {
    borderColor: 'rgba(124,140,255,0.35)',
    shadowColor: C.blue,
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
  },
  btn: {
    height: 52,
    borderRadius: R.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
    overflow: 'hidden',
  },
  btnSmall: { height: 38, borderRadius: 10, paddingHorizontal: 12 },
  btnSecondary: { backgroundColor: C.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  btnText: { fontSize: 16, fontWeight: '600', letterSpacing: -0.2 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 99 },
});
