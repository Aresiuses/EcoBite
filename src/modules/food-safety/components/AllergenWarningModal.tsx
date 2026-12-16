import React from 'react';
import { Modal, View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

type Props = {
  visible: boolean;
  /** allergen mode: the student's allergies found in the meal. dietary mode: the requirements the meal isn't tagged for. */
  items: string[];
  mode?: 'allergen' | 'dietary';
  onClose: () => void;
  /** dietary mode only: student chooses to reserve anyway */
  onConfirm?: () => void;
};

export default function AllergenWarningModal({ visible, items, mode = 'allergen', onClose, onConfirm }: Props) {
  const blocked = mode === 'allergen';
  const color = blocked ? '#B42318' : '#B54708';
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.card} accessibilityRole="alert">
          <Ionicons name={blocked ? 'warning' : 'alert-circle'} size={40} color={color} />
          <Text style={s.title}>{blocked ? 'This meal isn’t safe for you' : 'This meal may not match your diet'}</Text>
          <Text style={s.body}>
            {blocked
              ? `It contains ${items.join(', ')}, which you listed as an allergy. We’ve blocked this reservation.`
              : `It isn’t tagged ${items.join(', ')}. Check with the stall before you reserve.`}
          </Text>
          <Text style={s.hint}>You can update your preferences in Profile.</Text>

          {!blocked && onConfirm && (
            <Pressable style={[s.btn, { backgroundColor: color }]} onPress={onConfirm} accessibilityRole="button">
              <Text style={s.btnText}>Reserve anyway</Text>
            </Pressable>
          )}
          <Pressable
            style={[s.btn, !blocked && onConfirm ? s.secondary : { backgroundColor: color }]}
            onPress={onClose}
            accessibilityRole="button"
          >
            <Text style={[s.btnText, !blocked && onConfirm ? { color: '#344054' } : null]}>Back to feed</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 24, alignItems: 'center' },
  title: { fontSize: 18, fontWeight: '700', marginTop: 12, textAlign: 'center' },
  body: { fontSize: 15, color: '#344054', marginTop: 8, textAlign: 'center' },
  hint: { fontSize: 13, color: '#667085', marginTop: 8, textAlign: 'center' },
  btn: { marginTop: 14, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 24, alignSelf: 'stretch', alignItems: 'center' },
  secondary: { backgroundColor: '#F2F4F7' },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 15 },
});
