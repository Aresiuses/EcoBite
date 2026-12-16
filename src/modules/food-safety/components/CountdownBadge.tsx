// UC-FS01: visible time-to-discard countdown for vendors and students
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCountdown } from '../hooks/useCountdown';

type Props = { expiresAt: string | Date; onExpire?: () => void };

export default function CountdownBadge({ expiresAt, onExpire }: Props) {
  const ms = useCountdown(expiresAt);
  const mins = Math.floor(ms / 60000);

  React.useEffect(() => {
    if (ms === 0) onExpire?.();
  }, [ms, onExpire]);

  const expired = ms === 0;
  const urgent = !expired && mins < 30;
  const color = expired ? '#B42318' : urgent ? '#B54708' : '#067647';
  const bg = expired ? '#FEF3F2' : urgent ? '#FFFAEB' : '#ECFDF3';
  const label = expired ? 'Expired' : mins < 60 ? `${mins}m left` : `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m left`;

  return (
    <View style={[s.pill, { backgroundColor: bg }]} accessibilityLabel={`Time to discard: ${label}`}>
      <Ionicons name={expired ? 'close-circle' : 'time-outline'} size={14} color={color} />
      <Text style={[s.text, { color }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, alignSelf: 'flex-start' },
  text: { fontSize: 12, fontWeight: '600' },
});
