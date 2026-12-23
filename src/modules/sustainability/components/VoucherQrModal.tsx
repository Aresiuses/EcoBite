// v1.1 (supervisor feedback #2): QR-based points redemption.
// The student shows this voucher QR at the counter; the vendor scans it in the Scan tab
// (use_reward_voucher RPC). The modal listens with Realtime and flips to "Used" the moment
// the vendor accepts it, so both sides see the same result.
import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import { supabase } from '../../../lib/supabase';
import { COLORS, voucherQrValue } from '../constants';
import { Voucher } from '../types';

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
        <Modal visible={!!voucher} transparent animationType="slide" onRequestClose={onClose}>
            <View style={styles.backdrop}>
                {voucher ? (
                    <View style={styles.sheet}>
                        <Text style={styles.kicker}>{used ? 'VOUCHER USED' : 'REWARD VOUCHER'}</Text>
                        <Text style={styles.title}>{voucher.title}</Text>

                        {used ? (
                            <View style={styles.usedBox}>
                                <Ionicons name="checkmark-circle" size={64} color={COLORS.green} />
                                <Text style={styles.usedText}>
                                    Accepted at the counter{usedAt ? ` on ${formatDateTime(usedAt)}` : ''}.
                                </Text>
                            </View>
                        ) : expired ? (
                            <View style={styles.usedBox}>
                                <Ionicons name="time-outline" size={64} color={COLORS.red} />
                                <Text style={styles.usedText}>This voucher expired on {formatDateTime(voucher.expiresAt!)}.</Text>
                            </View>
                        ) : (
                            <>
                                <View style={styles.qrBox}>
                                    <QRCode value={voucherQrValue(voucher.code)} size={200} />
                                </View>
                                <Text style={styles.hint}>Show this QR to the vendor. It can be used once.</Text>
                            </>
                        )}

                        <Text style={[styles.code, (used || expired) && styles.codeUsed]}>{voucher.code}</Text>

                        {!used && !expired && (
                            <View style={styles.collectBox}>
                                <Text style={styles.collectLabel}>📍 Collect at</Text>
                                <Text style={styles.collectValue}>{voucher.collectAt ?? 'Any EcoBite vendor'}</Text>
                                {!!voucher.expiresAt && (
                                    <Text style={styles.collectExpiry}>Valid until {formatDateTime(voucher.expiresAt)}</Text>
                                )}
                            </View>
                        )}

                        {voucher.pointsSpent !== undefined && (
                            <Text style={styles.meta}>
                                −{voucher.pointsSpent} pts
                                {voucher.newBalance !== undefined ? ` · New balance ${voucher.newBalance} pts` : ''}
                            </Text>
                        )}
                        {!used && <Text style={styles.meta}>You can open this voucher again from History.</Text>}

                        <TouchableOpacity style={styles.btn} onPress={onClose}>
                            <Text style={styles.btnText}>Done</Text>
                        </TouchableOpacity>
                    </View>
                ) : null}
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' },
    sheet: {
        backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24,
        alignItems: 'center', gap: 4,
    },
    kicker: { fontSize: 12, fontWeight: '800', color: COLORS.green, letterSpacing: 1 },
    title: { fontSize: 20, fontWeight: '800', color: COLORS.text, textAlign: 'center' },
    qrBox: {
        padding: 16, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: COLORS.border,
        marginVertical: 14,
    },
    hint: { fontSize: 13, color: '#334155', textAlign: 'center' },
    usedBox: { alignItems: 'center', gap: 8, marginVertical: 18 },
    usedText: { fontSize: 14, color: COLORS.text, textAlign: 'center' },
    code: { fontSize: 22, fontWeight: '800', letterSpacing: 2, color: COLORS.greenDark, marginTop: 8 },
    codeUsed: { color: COLORS.muted, textDecorationLine: 'line-through' },
    meta: { fontSize: 12, color: COLORS.muted, textAlign: 'center' },
    collectBox: {
        alignSelf: 'stretch', backgroundColor: COLORS.greenLight, borderRadius: 10, padding: 10, marginTop: 10, alignItems: 'center',
    },
    collectLabel: { fontSize: 11, fontWeight: '800', color: COLORS.greenDark },
    collectValue: { fontSize: 14, fontWeight: '800', color: COLORS.text, marginTop: 2, textAlign: 'center' },
    collectExpiry: { fontSize: 11, color: COLORS.amber, fontWeight: '700', marginTop: 4 },
    btn: {
        backgroundColor: COLORS.green, borderRadius: 10, paddingVertical: 12, alignSelf: 'stretch',
        alignItems: 'center', marginTop: 14,
    },
    btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
