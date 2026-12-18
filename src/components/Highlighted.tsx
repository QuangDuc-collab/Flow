import React from 'react';
import { Text, TextStyle } from 'react-native';
import { C } from '../theme';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Tô nổi các cụm từ mục tiêu trong câu theo đúng ranh giới từ */
export function Highlighted({ text, terms, style, color = C.blue }: { text: string; terms: string[]; style?: TextStyle; color?: string }) {
  const valid = Array.from(new Set(terms.map((t) => t.trim()).filter(Boolean))).sort((a, b) => b.length - a.length);
  if (!valid.length) return <Text style={style}>{text}</Text>;

  const patterns = valid.map((t) => {
    const l = /^\w/.test(t) ? '\\b' : '';
    const r = /\w$/.test(t) ? '\\b' : '';
    return `${l}${esc(t)}${r}`;
  });
  const re = new RegExp(`(${patterns.join('|')})`, 'gi');
  const parts = text.split(re);

  return (
    <Text style={style}>
      {parts.map((p, i) =>
        valid.some((t) => t.toLowerCase() === p.toLowerCase()) ? (
          <Text key={i} style={{ color, fontWeight: '700' }}>
            {p}
          </Text>
        ) : (
          <Text key={i}>{p}</Text>
        ),
      )}
    </Text>
  );
}
