// v1.2: always-visible Pay Forward card on the Feed -> Plan > Pay Forward
import React from 'react';
import { rm } from '../../../lib/money';
import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PayForwardStatus } from '../../membership/types';
import { C, Card, CardLabel, t } from '../../../ui';

export default function PayForwardCard({ status, onPress }: { status: PayForwardStatus; onPress?: () => void }) {
    return (
        <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" style={({ pressed }) => pressed && { opacity: 0.75 }}>
            <Card>
                <CardLabel
                    icon="heart-outline"
                    label={status.is_promo_day ? 'Pay Forward Day!' : 'Pay Forward'}
                    right={<Ionicons name="chevron-forward" size={20} color={C.action} />}
                />
                <Text style={t.body}>
                    {status.is_promo_day
                        ? `Paid meals you reserve today are covered by donations while the pool lasts (${rm(status.balance)} left). Tap to add more.`
                        : `${rm(status.balance)} in the pool for ${formatPayForwardDay(status.promo_date)}. Tap to donate a meal for another student.`}
                </Text>
            </Card>
        </Pressable>
    );
}

/** "2026-12-31" -> "Pay Forward Day (Thu, 31 Dec)" without time-zone shifts. */
function formatPayForwardDay(ymd: string): string {
    const [y, m, d] = ymd.split('-').map(Number);
    const label = new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
    return `Pay Forward Day (${label})`;
}
