import React, { useState, useEffect, useRef } from 'react';
import { rm } from '../../../lib/money';
import {
    View, Text, TouchableOpacity, StyleSheet, Alert,
    Switch, TextInput, ActivityIndicator, Modal, ScrollView
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { supabase } from '../../../lib/supabase';
import { Vendor } from '../../../types/database';
import { parseVoucherCode } from '../../sustainability/constants';
import { parseGroupCode, parseHandoverCode } from '../../tapau/codes';
import VendorGroupModal from '../../tapau/components/VendorGroupModal';

// v1.1: reward vouchers (QR-based points redemption)
interface VoucherPreview {
    code: string;
    title: string;
    category: string | null;
    status: string;
    used_at: string | null;
    issued_at: string | null;
    reward_stall: string | null;
    valid_here: boolean;
    // v1.2 collection points
    reward_hub?: string | null;
    collect_scope?: 'any_vendor' | 'partner_stall' | 'offering_stall';
    expires_at?: string | null;
    expired?: boolean;
    student_name?: string | null;
}

interface VoucherReceipt {
    code: string;
    title: string;
    used_at: string;
}

// v1.2: price to collect at the counter (Pay Forward may cover it)
interface PaymentInfo {
    item_name: string;
    portions: number;
    total: number;
    covered: number;
    to_collect: number;
}

interface ClaimReceipt {
    item_name: string;
    portions: number;
    co2_saved_kg: number;
    points_awarded: number;
}

export default function QrScannerScreen() {
    const [permission, requestPermission] = useCameraPermissions();
    const [vendor, setVendor] = useState<Vendor | null>(null);
    const [loadingVendor, setLoadingVendor] = useState(true);

    // Scanner & Verification State
    const [scannedToken, setScannedToken] = useState<string | null>(null);
    const [manualToken, setManualToken] = useState('');
    const [byocVerified, setByocVerified] = useState(false);
    const [verifying, setVerifying] = useState(false);
    const [receipt, setReceipt] = useState<ClaimReceipt | null>(null);

    // Reward voucher state (v1.1)
    const [voucher, setVoucher] = useState<VoucherPreview | null>(null);
    const [lookingUpVoucher, setLookingUpVoucher] = useState(false);
    const [acceptingVoucher, setAcceptingVoucher] = useState(false);
    const [voucherReceipt, setVoucherReceipt] = useState<VoucherReceipt | null>(null);
    const lastScanRef = useRef<{ data: string; at: number } | null>(null);
    const [paymentInfo, setPaymentInfo] = useState<PaymentInfo | null>(null);
    const [groupCode, setGroupCode] = useState<string | null>(null); // v1.3: Tapau Buddy group QR

    // v1.2: when a pickup pass is captured, look up how much the student should pay
    useEffect(() => {
        setPaymentInfo(null);
        if (!scannedToken) return;
        let cancelled = false;
        supabase.rpc('reservation_payment_info', { p_qr_token: scannedToken }).then(({ data, error }) => {
            if (cancelled) return;
            if (error) {
                console.warn('[vendor] payment info failed:', error.message);
                return;
            }
            if (data) {
                const d = data as PaymentInfo;
                setPaymentInfo({ ...d, total: Number(d.total), covered: Number(d.covered), to_collect: Number(d.to_collect) });
            }
        });
        return () => {
            cancelled = true;
        };
    }, [scannedToken]);
    const busy = !!scannedToken || verifying || !!receipt || !!voucher || lookingUpVoucher || !!voucherReceipt || !!groupCode;

    useEffect(() => {
        fetchVendor();
    }, []);

    async function fetchVendor() {
        setLoadingVendor(true);
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
            const { data } = await supabase
                .from('vendors')
                .select('*')
                .eq('owner_id', user.id)
                .single();
            if (data) setVendor(data);
        }
        setLoadingVendor(false);
    }

    function handleBarcodeScanned({ data }: { data: string }) {
        if (busy) return;
        // The camera fires many times per second: ignore the same code for 4s (e.g. while an error alert is open).
        const now = Date.now();
        if (lastScanRef.current && lastScanRef.current.data === data && now - lastScanRef.current.at < 4000) return;
        lastScanRef.current = { data, at: now };
        routeCode(data);
    }

    // A scanned/typed code is a reward voucher (EB-XXXXXX), a Tapau Buddy group (TG-XXXXXXXX),
    // or a meal pickup pass token.
    function routeCode(raw: string) {
        const group = parseGroupCode(raw);
        if (group) {
            setGroupCode(group);
            setManualToken('');
            return;
        }
        if (parseHandoverCode(raw)) {
            Alert.alert('Handover QR', "This QR is for the student's tapau buddy, not the stall. Ask for the group QR or a pickup pass.");
            return;
        }
        const voucherCode = parseVoucherCode(raw);
        if (voucherCode) {
            lookupVoucher(voucherCode);
        } else {
            setScannedToken(raw.trim());
        }
    }

    async function lookupVoucher(code: string) {
        if (!vendor) {
            Alert.alert('Profile Required', 'Please set up your Stall Profile before accepting vouchers.');
            return;
        }
        setLookingUpVoucher(true);
        const { data, error } = await supabase.rpc('lookup_reward_voucher', { p_code: code });
        setLookingUpVoucher(false);
        if (error) {
            Alert.alert('Voucher Not Found', error.message);
            return;
        }
        setVoucher(data as VoucherPreview);
        setManualToken('');
    }

    async function acceptVoucher() {
        if (!voucher) return;
        setAcceptingVoucher(true);
        const { data, error } = await supabase.rpc('use_reward_voucher', { p_code: voucher.code });
        setAcceptingVoucher(false);
        if (error) {
            Alert.alert('Could Not Accept Voucher', error.message, [{ text: 'OK', onPress: () => setVoucher(null) }]);
            return;
        }
        setVoucher(null);
        setVoucherReceipt(data as VoucherReceipt);
    }

    async function handleConfirmClaim(tokenToVerify: string) {
        if (!vendor) {
            Alert.alert('Profile Required', 'Please set up your Stall Profile before scanning QR codes.');
            return;
        }
        if (!tokenToVerify.trim()) {
            Alert.alert('Invalid Token', 'No QR token detected.');
            return;
        }

        setVerifying(true);
        const { data, error } = await supabase.rpc('verify_qr_claim', {
            p_qr_token: tokenToVerify.trim(),
            p_vendor_id: vendor.id,
            p_byoc_verified: byocVerified,
        });
        setVerifying(false);

        if (error) {
            Alert.alert('Verification Failed', error.message, [
                {
                    text: 'Scan Again',
                    onPress: () => {
                        setScannedToken(null);
                        setByocVerified(false);
                    },
                },
            ]);
            return;
        }

        if (data) {
            setReceipt(data as ClaimReceipt);
            setScannedToken(null);
            setManualToken('');
            setByocVerified(false);
        }
    }

    if (loadingVendor) {
        return <ActivityIndicator style={{ flex: 1 }} size="large" color="#16a34a" />;
    }

    if (!permission) {
        return <View style={styles.container} />;
    }

    return (
        <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
            <Text style={styles.header}>Scan Student QR Pass</Text>
            <Text style={styles.subtext}>
                Point your camera at the student's reservation QR code to verify pickup and award eco-points,
                or at a reward voucher QR to accept it.
            </Text>

            {/* Camera Viewport */}
            {!permission.granted ? (
                <View style={styles.permissionCard}>
                    <Text style={styles.permissionTitle}>Camera Access Required</Text>
                    <Text style={styles.permissionSub}>
                        EcoBite needs camera access to scan student reservation QR codes at the counter.
                    </Text>
                    <TouchableOpacity style={styles.primaryBtn} onPress={requestPermission}>
                        <Text style={styles.primaryBtnText}>Enable Camera</Text>
                    </TouchableOpacity>
                </View>
            ) : (
                <View style={styles.cameraWrapper}>
                    <CameraView
                        style={styles.camera}
                        facing="back"
                        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                        onBarcodeScanned={busy ? undefined : handleBarcodeScanned}
                    />
                    <View style={styles.scanFrameOverlay}>
                        <View style={styles.scanBox} />
                        <Text style={styles.scanHint}>
                            {lookingUpVoucher
                                ? 'Checking voucher…'
                                : busy
                                    ? 'QR Code Captured!'
                                    : 'Align QR code inside the frame'}
                        </Text>
                    </View>
                </View>
            )}

            {/* Manual Token Entry (Useful for testing before Student UI is built) */}
            <View style={styles.manualCard}>
                <Text style={styles.manualTitle}>Manual Entry (Pickup Token or Voucher Code)</Text>
                <TextInput
                    style={styles.input}
                    placeholder="Pickup qr_token, or voucher code e.g. EB-1A2B3C"
                    autoCapitalize="none"
                    value={manualToken}
                    onChangeText={setManualToken}
                />
                <TouchableOpacity
                    style={[styles.secondaryBtn, (!manualToken.trim() || lookingUpVoucher) && { opacity: 0.5 }]}
                    disabled={!manualToken.trim() || lookingUpVoucher}
                    onPress={() => routeCode(manualToken)}
                >
                    <Text style={styles.secondaryBtnText}>
                        {lookingUpVoucher ? 'Checking…' : 'Verify Manually'}
                    </Text>
                </TouchableOpacity>
            </View>

            {/* v1.3: Tapau Buddy group pickup */}
            <VendorGroupModal code={groupCode} onClose={() => setGroupCode(null)} />

            {/* Confirmation Sheet Modal (BYOC Check + Finalize) */}
            <Modal
                visible={scannedToken !== null}
                transparent
                animationType="slide"
                onRequestClose={() => setScannedToken(null)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <Text style={styles.badge}>QR CODE DETECTED</Text>
                        <Text style={styles.modalTitle}>Confirm Meal Handover</Text>
                        <Text style={styles.tokenPreview} numberOfLines={1}>
                            Token: {scannedToken}
                        </Text>

                        {paymentInfo && (
                            <View style={[styles.payBox, paymentInfo.covered > 0 && styles.payBoxCovered]}>
                                <Text style={styles.payItem}>
                                    {paymentInfo.portions}x {paymentInfo.item_name}
                                </Text>
                                <Text style={styles.payCollect}>
                                    Collect {rm(paymentInfo.to_collect)} from the student
                                </Text>
                                {paymentInfo.covered > 0 && (
                                    <Text style={styles.payNote}>
                                        💚 {rm(paymentInfo.covered)} is covered by Pay Forward. EcoBite pays your stall.
                                    </Text>
                                )}
                            </View>
                        )}

                        <View style={styles.byocBox}>
                            <View style={{ flex: 1, paddingRight: 10 }}>
                                <Text style={styles.byocTitle}>Bring Your Own Container (BYOC)?</Text>
                                <Text style={styles.byocSub}>
                                    Toggle ON if the student brought a reusable container (+5 bonus eco-points).
                                </Text>
                            </View>
                            <Switch
                                value={byocVerified}
                                onValueChange={setByocVerified}
                                trackColor={{ true: '#16a34a' }}
                            />
                        </View>

                        <View style={styles.modalBtnRow}>
                            <TouchableOpacity
                                style={styles.cancelBtn}
                                disabled={verifying}
                                onPress={() => {
                                    setScannedToken(null);
                                    setByocVerified(false);
                                }}
                            >
                                <Text style={styles.cancelText}>Cancel</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={styles.confirmBtn}
                                disabled={verifying}
                                onPress={() => scannedToken && handleConfirmClaim(scannedToken)}
                            >
                                {verifying ? (
                                    <ActivityIndicator color="#fff" />
                                ) : (
                                    <Text style={styles.confirmText}>Complete Claim</Text>
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Verified Claim Receipt Modal */}
            <Modal
                visible={receipt !== null}
                transparent
                animationType="fade"
                onRequestClose={() => setReceipt(null)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <Text style={styles.successBadge}>✓ CLAIM VERIFIED</Text>
                        <Text style={styles.modalTitle}>Handover Complete</Text>

                        {receipt && (
                            <View style={styles.receiptBox}>
                                <Text style={styles.receiptLine}>
                                    <Text style={styles.bold}>Item:</Text> {receipt.portions}x {receipt.item_name}
                                </Text>
                                <Text style={styles.receiptLine}>
                                    <Text style={styles.bold}>CO₂e Prevented:</Text> {receipt.co2_saved_kg} kg
                                </Text>
                                <Text style={styles.receiptLine}>
                                    <Text style={styles.bold}>Student Eco-Points:</Text> +{receipt.points_awarded} pts
                                </Text>
                            </View>
                        )}

                        <TouchableOpacity style={styles.primaryBtn} onPress={() => setReceipt(null)}>
                            <Text style={styles.primaryBtnText}>Scan Next Student</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
            {/* Reward Voucher Check (v1.1) */}
            <Modal
                visible={voucher !== null}
                transparent
                animationType="slide"
                onRequestClose={() => setVoucher(null)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <Text style={styles.voucherBadge}>REWARD VOUCHER</Text>
                        <Text style={styles.modalTitle}>{voucher?.title}</Text>
                        <Text style={styles.tokenPreview}>
                            Code: {voucher?.code}{voucher?.student_name ? ` · ${voucher.student_name}` : ''}
                        </Text>

                        {voucher && voucher.status === 'used' ? (
                            <View style={[styles.voucherStatus, styles.voucherStatusBad]}>
                                <Text style={styles.voucherStatusTitleBad}>Already used</Text>
                                <Text style={styles.voucherStatusSub}>
                                    This voucher was accepted
                                    {voucher.used_at ? ` on ${new Date(voucher.used_at).toLocaleString()}` : ''}. Do not hand
                                    over the reward again.
                                </Text>
                            </View>
                        ) : voucher && voucher.expired ? (
                            <View style={[styles.voucherStatus, styles.voucherStatusBad]}>
                                <Text style={styles.voucherStatusTitleBad}>Expired</Text>
                                <Text style={styles.voucherStatusSub}>
                                    This voucher expired
                                    {voucher.expires_at ? ` on ${new Date(voucher.expires_at).toLocaleDateString()}` : ''}. Do not hand
                                    over the reward.
                                </Text>
                            </View>
                        ) : voucher && !voucher.valid_here ? (
                            <View style={[styles.voucherStatus, styles.voucherStatusBad]}>
                                <Text style={styles.voucherStatusTitleBad}>Collect at another stall</Text>
                                <Text style={styles.voucherStatusSub}>
                                    {voucher.collect_scope === 'partner_stall'
                                        ? `This item is held by the student's desasiswa partner stall: ${voucher.reward_stall ?? 'another stall'}${voucher.reward_hub ? ` (${voucher.reward_hub})` : ''}.`
                                        : `This reward can only be used at ${voucher.reward_stall ?? 'the stall that offered it'}.`}
                                </Text>
                            </View>
                        ) : (
                            <View style={[styles.voucherStatus, styles.voucherStatusOk]}>
                                <Text style={styles.voucherStatusTitleOk}>Valid · not used yet</Text>
                                <Text style={styles.voucherStatusSub}>
                                    {voucher?.collect_scope === 'partner_stall'
                                        ? 'You are this student\'s desasiswa partner stall. Give them the item, then tap Accept.'
                                        : 'Hand over the reward, then tap Accept. The voucher can only be used once.'}
                                    {voucher?.expires_at ? ` Valid until ${new Date(voucher.expires_at).toLocaleDateString()}.` : ''}
                                </Text>
                            </View>
                        )}

                        <View style={styles.modalBtnRow}>
                            <TouchableOpacity
                                style={styles.cancelBtn}
                                disabled={acceptingVoucher}
                                onPress={() => setVoucher(null)}
                            >
                                <Text style={styles.cancelText}>
                                    {voucher && (voucher.status === 'used' || voucher.expired || !voucher.valid_here) ? 'Close' : 'Cancel'}
                                </Text>
                            </TouchableOpacity>

                            {voucher && voucher.status !== 'used' && !voucher.expired && voucher.valid_here && (
                                <TouchableOpacity
                                    style={styles.confirmBtn}
                                    disabled={acceptingVoucher}
                                    onPress={acceptVoucher}
                                >
                                    {acceptingVoucher ? (
                                        <ActivityIndicator color="#fff" />
                                    ) : (
                                        <Text style={styles.confirmText}>Accept Voucher</Text>
                                    )}
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Voucher Accepted Receipt (v1.1) */}
            <Modal
                visible={voucherReceipt !== null}
                transparent
                animationType="fade"
                onRequestClose={() => setVoucherReceipt(null)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <Text style={styles.successBadge}>✓ VOUCHER ACCEPTED</Text>
                        <Text style={styles.modalTitle}>{voucherReceipt?.title}</Text>
                        <View style={styles.receiptBox}>
                            <Text style={styles.receiptLine}>
                                <Text style={styles.bold}>Code:</Text> {voucherReceipt?.code}
                            </Text>
                            <Text style={styles.receiptLine}>
                                <Text style={styles.bold}>Accepted:</Text>{' '}
                                {voucherReceipt ? new Date(voucherReceipt.used_at).toLocaleString() : ''}
                            </Text>
                        </View>
                        <TouchableOpacity style={styles.primaryBtn} onPress={() => setVoucherReceipt(null)}>
                            <Text style={styles.primaryBtnText}>Scan Next</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f8fafc', padding: 20 },
    header: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
    subtext: { fontSize: 13, color: '#64748b', marginTop: 4, marginBottom: 16 },
    permissionCard: { backgroundColor: '#fff', padding: 20, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', alignItems: 'center' },
    permissionTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a', marginBottom: 6 },
    permissionSub: { fontSize: 13, color: '#64748b', textAlign: 'center', marginBottom: 14 },
    cameraWrapper: { height: 300, borderRadius: 16, overflow: 'hidden', backgroundColor: '#0f172a', position: 'relative' },
    camera: { flex: 1 },
    scanFrameOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.25)' },
    scanBox: { width: 190, height: 190, borderWidth: 3, borderColor: '#22c55e', borderRadius: 16, backgroundColor: 'transparent' },
    scanHint: { color: '#fff', fontWeight: '700', fontSize: 13, marginTop: 14, backgroundColor: 'rgba(15,23,42,0.75)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12 },
    manualCard: { backgroundColor: '#fff', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', marginTop: 18 },
    manualTitle: { fontSize: 13, fontWeight: '700', color: '#334155', marginBottom: 8 },
    input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 11, fontSize: 14, marginBottom: 10 },
    primaryBtn: { backgroundColor: '#16a34a', padding: 14, borderRadius: 10, alignItems: 'center', width: '100%' },
    primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
    secondaryBtn: { backgroundColor: '#0f172a', padding: 12, borderRadius: 8, alignItems: 'center' },
    secondaryBtnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.6)', justifyContent: 'center', padding: 20 },
    modalCard: { backgroundColor: '#fff', borderRadius: 14, padding: 20 },
    badge: { fontSize: 11, fontWeight: '800', color: '#16a34a', letterSpacing: 0.6, marginBottom: 4 },
    successBadge: { fontSize: 12, fontWeight: '800', color: '#16a34a', marginBottom: 4 },
    modalTitle: { fontSize: 20, fontWeight: '700', color: '#0f172a', marginBottom: 6 },
    tokenPreview: { fontSize: 12, color: '#64748b', backgroundColor: '#f1f5f9', padding: 8, borderRadius: 6, marginBottom: 14, fontFamily: 'monospace' },
    byocBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f0fdf4', borderWidth: 1, borderColor: '#bbf7d0', borderRadius: 10, padding: 12, marginBottom: 16 },
    byocTitle: { fontSize: 14, fontWeight: '700', color: '#14532d' },
    byocSub: { fontSize: 12, color: '#166534', marginTop: 2 },
    modalBtnRow: { flexDirection: 'row', gap: 10 },
    cancelBtn: { flex: 1, padding: 13, borderRadius: 10, backgroundColor: '#f1f5f9', alignItems: 'center' },
    cancelText: { color: '#475569', fontWeight: '600' },
    confirmBtn: { flex: 2, padding: 13, borderRadius: 10, backgroundColor: '#16a34a', alignItems: 'center' },
    confirmText: { color: '#fff', fontWeight: '700' },
    receiptBox: { backgroundColor: '#f8fafc', padding: 14, borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', marginVertical: 14, gap: 6 },
    receiptLine: { fontSize: 14, color: '#1e293b' },
    bold: { fontWeight: '700' },
    payBox: { borderRadius: 10, padding: 12, marginBottom: 14, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0' },
    payBoxCovered: { backgroundColor: '#fdf2f8', borderColor: '#fbcfe8' },
    payItem: { fontSize: 13, color: '#475569' },
    payCollect: { fontSize: 16, fontWeight: '800', color: '#0f172a', marginTop: 2 },
    payNote: { fontSize: 12, color: '#db2777', fontWeight: '700', marginTop: 4 },
    voucherBadge: { fontSize: 11, fontWeight: '800', color: '#b45309', letterSpacing: 0.6, marginBottom: 4 },
    voucherStatus: { borderRadius: 10, padding: 12, marginBottom: 16, borderWidth: 1 },
    voucherStatusOk: { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' },
    voucherStatusBad: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
    voucherStatusTitleOk: { fontSize: 14, fontWeight: '800', color: '#15803d' },
    voucherStatusTitleBad: { fontSize: 14, fontWeight: '800', color: '#dc2626' },
    voucherStatusSub: { fontSize: 12, color: '#334155', marginTop: 2 },
});
