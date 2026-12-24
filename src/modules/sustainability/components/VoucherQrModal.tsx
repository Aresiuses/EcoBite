// v1.1 (supervisor feedback #2): QR-based points redemption.
// The student shows this voucher QR at the counter; the vendor scans it in the Scan tab
// (use_reward_voucher RPC). The modal listens with Realtime and flips to "Used" the moment
// the vendor accepts it, so both sides see the same result.
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { voucherQrValue } from '../constants';
import { Voucher } from '../types';
import { Button, C, CardLabel, IconLine, QrPanel, S, Sheet, t } from '../../../ui';

interface Props {
    voucher: Voucher | null;
    onClose: () => void;
    onUsed?: () => void; // e.g. refresh the History list
}

function formatDateTime(iso: string): string {
    const d = new Date(iso);
    return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
    })}`;
}

export default function VoucherQrModal({ voucher, onClose, onUsed }: Props) {
    const [status, setStatus] = useState<string>('issued');
    const [usedAt, setUsedAt] = useState<string | null>(null);

    // Reset when a different voucher is opened
    useEffect(() => {
        setStatus(voucher?.status ?? 'issued');
        setUsedAt(voucher?.usedAt ?? null);
    }, [voucher?.code, voucher?.status, voucher?.usedAt]);

    // Live update while the voucher is on screen
    useEffect(() => {
        if (!voucher || voucher.status === 'used') return;
        const channel = supabase
            .channel(`voucher-${voucher.code}`)
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'reward_redemptions',
                    filter: `redemption_code=eq.${voucher.code}`,
                },
                (payload) => {
                    const row = payload.new as { status?: string; used_at?: string | null };
                    if (row.status === 'used') {
                        setStatus('used');
                        setUsedAt(row.used_at ?? new Date().toISOString());
                        onUsed?.();
                    }
                }
            )
            .subscribe();
        return () => {
            supabase.removeChannel(channel);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [voucher?.code, voucher?.status]);

    const used = status === 'used';
    const expired = !used && !!voucher?.expiresAt && new Date(voucher.expiresAt).getTime() <= Date.now();

    return (
        <Sheet visible={!!voucher} onClose={onClose}>
            {voucher ? (
                <>
                    <CardLabel icon="gift-outline" label={used ? 'Voucher used' : 'Reward voucher'} />
                    <Text style={t.title}>{voucher.title}</Text>

                    {used || expired ? (
                        <View style={{ alignItems: 'center', gap: S.sm, marginVertical: S.xl }}>
                            <Ionicons name={used ? 'checkmark-circle' : 'time-outline'} size={56} color={used ? C.action : C.cili} />
                            <Text style={[t.strong, { textAlign: 'center' }]}>
                                {used
                                    ? `Accepted at the counter${usedAt ? ` on ${formatDateTime(usedAt)}` : ''}.`
                                    : `This voucher expired on ${formatDateTime(voucher.expiresAt!)}.`}
                            </Text>
                            <Text style={[t.code, { color: C.inkSoft, textDecorationLine: 'line-through' }]}>{voucher.code}</Text>
                        </View>
                    ) : (
                        <>
                            <QrPanel value={voucherQrValue(voucher.code)} code={voucher.code} />
                            <Text style={[t.body, { textAlign: 'center', marginBottom: S.md }]}>Show this QR to the vendor. It can be used once.</Text>
                            <IconLine icon="location-outline">Collect at {voucher.collectAt ?? 'Any EcoBite vendor'}</IconLine>
                            {voucher.expiresAt ? <IconLine icon="time-outline" color={C.kunyitText}>Valid until {formatDateTime(voucher.expiresAt)}</IconLine> : null}
                        </>
                    )}

                    {voucher.pointsSpent !== undefined ? (
                        <IconLine icon="star-outline">
                            −{voucher.pointsSpent} pts{voucher.newBalance !== undefined ? `. New balance ${voucher.newBalance} pts` : ''}
                        </IconLine>
                    ) : null}
                    {!used ? <Text style={[t.small, { color: C.inkSoft, marginTop: S.md }]}>You can open this voucher again from History.</Text> : null}
                    <Button style={{ marginTop: S.lg }} label="Done" onPress={onClose} />
                </>
            ) : null}
        </Sheet>
    );
}
