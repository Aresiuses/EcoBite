import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, C, S, Sheet, t } from '../../../ui';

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
  const canConfirm = !blocked && !!onConfirm;
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={s.box} accessibilityRole="alert">
        <Ionicons name={blocked ? 'warning' : 'alert-circle'} size={40} color={blocked ? C.cili : C.kunyitText} />
        <Text style={t.title}>{blocked ? 'This meal isn’t safe for you' : 'This meal may not match your diet'}</Text>
        <Text style={t.body}>
          {blocked
            ? `It contains ${items.join(', ')}, which you listed as an allergy. We’ve blocked this reservation.`
            : `It isn’t tagged ${items.join(', ')}. Check with the stall before you reserve.`}
        </Text>
        <Text style={[t.small, { color: C.inkSoft }]}>You can update your preferences in Profile.</Text>
      </View>
      {canConfirm ? <Button label="Reserve anyway" kind="outline" onPress={onConfirm} style={{ marginBottom: S.sm }} /> : null}
      <Button label="Back to feed" onPress={onClose} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  box: { gap: S.sm, marginBottom: S.xl },
});
