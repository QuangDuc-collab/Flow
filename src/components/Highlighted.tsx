import React from 'react';
import { Text, TextStyle } from 'react-native';
import { C } from '../theme';

/** Tô nổi các cụm từ mục tiêu trong câu */
export function Highlighted({ text, terms, style, color = C.blue }: { text: string; terms: string[]; style?: TextStyle; color?: string }) {
  const valid = terms.filter(Boolean).sort((a, b) => b.length - a.length);
  if (!valid.length) return <Text style={style}>{text}</Text>;
  const esc = valid.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${esc.join('|')})`, 'gi');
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
