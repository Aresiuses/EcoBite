// UC-S05 / UC-S06: The QR pass the vendor scans at the counter.
import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { COLORS } from '../constants';
import { formatDeadline } from '../utils';

export interface QrPass {
    qrToken: string;
    itemName: string;
    stallName: string;
    hub: string;
    expiresAt: string;
}

interface Props {
    pass: QrPass | null;
    onClose: () => void;
    onTapau?: () => void; // v1.3: offer to bring meals back for others
}

export default function QrPassModal({ pass, onClose, onTapau }: Props) {
    return (
        <Modal visible={!!pass} transparent animationType="slide" onRequestClose={onClose}>
            <View style={styles.backdrop}>
                {pass ? (
                    <View style={styles.sheet}>
                        <Text style={styles.title}>Your Pickup Pass</Text>
                        <Text style={styles.item}>{pass.itemName}</Text>
                        <Text style={styles.sub}>{pass.stallName} · {pass.hub}</Text>

                        <View style={styles.qrBox}>
                            <QRCode value={pass.qrToken} size={200} />
                        </View>

                        <Text style={styles.deadline}>Collect before {formatDeadline(pass.expiresAt)}</Text>
                        <Text style={styles.tip}>
                            Show this to the vendor. Bring your own container 🥡 for bonus eco-points!
                        </Text>
                        <Text style={styles.token}>Code: {pass.qrToken.slice(0, 8).toUpperCase()}</Text>

                        {onTapau ? (
                            <TouchableOpacity style={styles.tapauBtn} onPress={onTapau}>
                                <Text style={styles.tapauText}>🛍️ I can tapau for others</Text>
                            </TouchableOpacity>
                        ) : null}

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
        backgroundColor: '#fff',
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        padding: 24,
        alignItems: 'center',
    },
    title: { fontSize: 13, fontWeight: '700', color: COLORS.green, textTransform: 'uppercase', letterSpacing: 1 },
    item: { fontSize: 22, fontWeight: '800', color: COLORS.text, marginTop: 6 },
    sub: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
    qrBox: { padding: 16, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, marginVertical: 18 },
    deadline: { fontSize: 15, fontWeight: '700', color: COLORS.red },
    tip: { fontSize: 13, color: '#334155', textAlign: 'center', marginTop: 8 },
    token: { fontSize: 12, color: COLORS.muted, marginTop: 8, fontFamily: 'monospace' },
    btn: { backgroundColor: COLORS.green, borderRadius: 10, paddingVertical: 12, alignSelf: 'stretch', alignItems: 'center', marginTop: 18 },
    tapauBtn: { borderWidth: 1, borderColor: '#6d28d9', borderRadius: 10, paddingVertical: 11, alignSelf: 'stretch', alignItems: 'center', marginTop: 14 },
    tapauText: { color: '#6d28d9', fontWeight: '700', fontSize: 15 },
    btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
