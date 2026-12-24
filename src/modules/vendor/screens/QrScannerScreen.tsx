import React, { useState, useEffect, useRef } from 'react';
import { rm } from '../../../lib/money';
import { ActivityIndicator, Keyboard, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { supabase } from '../../../lib/supabase';
import { Vendor } from '../../../types/database';
import { parseVoucherCode } from '../../sustainability/constants';
import { parseGroupCode, parseHandoverCode } from '../../tapau/codes';
import VendorGroupModal from '../../tapau/components/VendorGroupModal';
import VendorPage, { VendorLoading } from '../components/VendorPage';
import { Button, C, Card, CardLabel, Field, IconLine, Notice, R, Result, S, Sheet, StatRow, SwitchRow, t } from '../../../ui';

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

// Anything that went wrong, shown as a red result until the vendor closes it
interface Failure { title: string; message: string; button: string }

export default function QrScannerScreen() {
    const { height } = useWindowDimensions();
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
    const [paymentChecked, setPaymentChecked] = useState(false); // the lookup is over, with or without an answer
    const [failure, setFailure] = useState<Failure | null>(null);
    const [keyboardOpen, setKeyboardOpen] = useState(false);
    const [groupCode, setGroupCode] = useState<string | null>(null); // v1.3: Tapau Buddy group QR

    // v1.2: when a pickup pass is captured, look up how much the student should pay
    useEffect(() => {
        setPaymentInfo(null);
        setPaymentChecked(false);
        if (!scannedToken) return;
        let cancelled = false;
        supabase.rpc('reservation_payment_info', { p_qr_token: scannedToken }).then(({ data, error }) => {
            if (cancelled) return;
            setPaymentChecked(true);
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
    const busy = !!scannedToken || verifying || !!receipt || !!voucher || lookingUpVoucher || !!voucherReceipt || !!groupCode || !!failure;

    useEffect(() => {
        fetchVendor();
    }, []);

    useEffect(() => {
        const subs = [
            Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true)),
            Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false)),
        ];
        return () => subs.forEach((sub) => sub.remove());
    }, []);

    function fail(title: string, message: string, button = 'OK') {
        setFailure({ title, message, button });
    }

    function closeFailure() {
        setFailure(null);
        setVoucher(null);
        closePass();
    }

    function closePass() {
        setScannedToken(null);
        setByocVerified(false);
    }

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
            fail('Handover QR', "This QR is for the student's tapau buddy, not the stall. Ask for the group QR or a pickup pass.");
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
            fail('Profile Required', 'Please set up your Stall Profile before accepting vouchers.');
            return;
        }
        setLookingUpVoucher(true);
        const { data, error } = await supabase.rpc('lookup_reward_voucher', { p_code: code });
        setLookingUpVoucher(false);
        if (error) {
            fail('Voucher Not Found', error.message);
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
            fail('Could Not Accept Voucher', error.message);
            return;
        }
        setVoucher(null);
        setVoucherReceipt(data as VoucherReceipt);
    }

    async function handleConfirmClaim(tokenToVerify: string) {
        if (!vendor) {
            fail('Profile Required', 'Please set up your Stall Profile before scanning QR codes.');
            return;
        }
        if (!tokenToVerify.trim()) {
            fail('Invalid Token', 'No QR token detected.');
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
            fail('Verification Failed', error.message, 'Scan Again');
            return;
        }

        if (data) {
            setReceipt(data as ClaimReceipt);
            setScannedToken(null);
            setManualToken('');
            setByocVerified(false);
        }
    }

    if (loadingVendor || !permission) {
        return <VendorLoading />;
    }

    const bad = !!voucher && (voucher.status === 'used' || !!voucher.expired || !voucher.valid_here);

    // Only one of these is open at a time, so they share one sheet: the result replaces the question.
    const sheet = failure ? (
        <>
            <Result ok={false} title={failure.title}>{failure.message}</Result>
            <Button style={s.big} label={failure.button} onPress={closeFailure} />
        </>
    ) : receipt ? (
        <>
            <Result ok title="Claim verified">Handover complete</Result>
            <Text style={[t.price, s.center]}>{receipt.portions} × {receipt.item_name}</Text>
            <View style={s.stats}>
                <StatRow label="CO₂e prevented" value={`${receipt.co2_saved_kg} kg`} />
                <StatRow label="Student eco-points" value={receipt.points_awarded > 0 ? `+${receipt.points_awarded} pts` : 'Daily limit reached'} last />
            </View>
            <Button style={s.big} label="Scan Next Student" onPress={() => setReceipt(null)} />
        </>
    ) : voucherReceipt ? (
        <>
            <Result ok title="Voucher accepted" />
            <Text style={[t.price, s.center]}>{voucherReceipt.title}</Text>
            <View style={s.stats}>
                <StatRow label="Code" value={voucherReceipt.code} />
                <StatRow label="Accepted" value={new Date(voucherReceipt.used_at).toLocaleString()} last />
            </View>
            <Button style={s.big} label="Scan Next" onPress={() => setVoucherReceipt(null)} />
        </>
    ) : voucher ? (
        <>
            <CardLabel icon="gift-outline" label="Reward voucher" />
            <Text style={t.price} accessibilityRole="header">{voucher.title}</Text>
            {voucher.student_name ? <Text style={t.body}>For {voucher.student_name}</Text> : null}
            <Text style={[t.code, s.code]}>{voucher.code}</Text>

            {voucher.status === 'used' ? (
                <Result ok={false} title="Already used">
                    This voucher was accepted
                    {voucher.used_at ? ` on ${new Date(voucher.used_at).toLocaleString()}` : ''}. Do not hand over the reward again.
                </Result>
            ) : voucher.expired ? (
                <Result ok={false} title="Expired">
                    This voucher expired
                    {voucher.expires_at ? ` on ${new Date(voucher.expires_at).toLocaleDateString()}` : ''}. Do not hand over the reward.
                </Result>
            ) : !voucher.valid_here ? (
                <Result ok={false} title="Collect at another stall">
                    {voucher.collect_scope === 'partner_stall'
                        ? `This item is held by the student's desasiswa partner stall: ${voucher.reward_stall ?? 'another stall'}${voucher.reward_hub ? ` (${voucher.reward_hub})` : ''}.`
                        : `This reward can only be used at ${voucher.reward_stall ?? 'the stall that offered it'}.`}
                </Result>
            ) : (
                <Result ok title="Valid, not used yet">
                    {voucher.collect_scope === 'partner_stall'
                        ? 'You are this student\'s desasiswa partner stall. Give them the item, then tap Accept.'
                        : 'Hand over the reward, then tap Accept. The voucher can only be used once.'}
                    {voucher.expires_at ? ` Valid until ${new Date(voucher.expires_at).toLocaleDateString()}.` : ''}
                </Result>
            )}

            {bad ? null : <Button style={s.big} icon="checkmark" label="Accept Voucher" loading={acceptingVoucher} onPress={acceptVoucher} />}
            <Button kind="outline" label={bad ? 'Close' : 'Cancel'} disabled={acceptingVoucher} onPress={() => setVoucher(null)} />
        </>
    ) : scannedToken !== null ? (
        <>
            <CardLabel icon="qr-code-outline" label="QR code detected" />
            <Text style={t.title} accessibilityRole="header">Confirm meal handover</Text>
            {paymentInfo ? (
                <View style={s.panel}>
                    <Text style={t.price}>Give {paymentInfo.portions} × {paymentInfo.item_name}</Text>
                    <Text style={[t.display, s.collect]}>Collect {rm(paymentInfo.to_collect)}</Text>
                    <Text style={t.body}>from the student</Text>
                    {paymentInfo.covered > 0 ? (
                        <IconLine icon="heart">{rm(paymentInfo.covered)} is covered by Pay Forward. EcoBite pays your stall.</IconLine>
                    ) : null}
                </View>
            ) : paymentChecked ? (
                <View style={{ marginTop: S.md }}>
                    <Notice
                        icon="help-circle-outline" tone="warning" live title="Food and price not found"
                        text="The code may be wrong or from another stall. Check the student's pass before you give any food."
                    />
                </View>
            ) : (
                <View style={[s.panel, s.checking]}>
                    <ActivityIndicator color={C.action} />
                    <Text style={t.body}>Checking the food and price…</Text>
                </View>
            )}

            <SwitchRow
                label="Bring Your Own Container (BYOC)?"
                hint="Toggle ON if the student brought a reusable container (+5 bonus eco-points)."
                value={byocVerified} onChange={setByocVerified}
            />
            <Text style={[t.small, s.token]} numberOfLines={1}>Token: {scannedToken}</Text>

            <Button style={s.big} icon="checkmark" label="Complete Claim" loading={verifying} onPress={() => handleConfirmClaim(scannedToken)} />
            <Button kind="outline" label="Cancel" disabled={verifying} onPress={closePass} />
        </>
    ) : null;

    function closeSheet() { // the phone's back button and the Esc key
        if (verifying || acceptingVoucher) return;
        if (failure) closeFailure();
        else if (receipt) setReceipt(null);
        else if (voucherReceipt) setVoucherReceipt(null);
        else if (voucher) setVoucher(null);
        else closePass();
    }

    // Most of the screen is for the camera. While someone types a code it makes room for the keyboard.
    const cameraHeight = keyboardOpen ? 140 : Math.max(280, Math.min(560, height - 430));

    return (
        <VendorPage title="Scan Student QR Pass">
            {/* Nothing is drawn over the camera: its edge is the frame, and the status is written below it. */}
            {!permission.granted ? (
                <Card>
                    <CardLabel icon="camera-outline" label="Camera access required" />
                    <Text style={[t.body, { marginBottom: S.md }]}>EcoBite needs camera access to scan student reservation QR codes at the counter.</Text>
                    <Button label="Enable Camera" onPress={requestPermission} />
                </Card>
            ) : (
                <>
                    <View style={[s.camera, { height: cameraHeight }]}>
                        <CameraView
                            style={{ flex: 1 }}
                            facing="back"
                            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                            onBarcodeScanned={busy ? undefined : handleBarcodeScanned}
                        />
                    </View>
                    <Text style={[t.strong, s.status]} accessibilityLiveRegion="polite">
                        {lookingUpVoucher ? 'Checking voucher…' : busy ? 'QR code captured!' : 'Align QR code inside the frame'}
                    </Text>
                </>
            )}

            <Card style={{ gap: S.md }}>
                <Field
                    label="Manual entry (pickup token or voucher code)" placeholder="e.g. EB-1A2B3C"
                    style={{ fontFamily: t.code.fontFamily }} autoCapitalize="none" autoCorrect={false} value={manualToken} onChangeText={setManualToken}
                />
                <Button
                    kind="outline" label="Verify Manually" onPress={() => routeCode(manualToken)}
                    loading={lookingUpVoucher} disabled={!manualToken.trim() || lookingUpVoucher}
                />
            </Card>
            <Text style={[t.small, { color: C.inkSoft }]}>
                Point your camera at the student's reservation QR code to verify pickup and award eco-points,
                or at a reward voucher QR to accept it.
            </Text>

            {/* v1.3: Tapau Buddy group pickup */}
            <VendorGroupModal code={groupCode} onClose={() => setGroupCode(null)} />
            <Sheet visible={sheet !== null} onClose={closeSheet}>{sheet}</Sheet>
        </VendorPage>
    );
}

const s = StyleSheet.create({
    camera: { borderRadius: R.card, overflow: 'hidden', backgroundColor: C.ink },
    status: { textAlign: 'center', marginVertical: S.md },
    center: { textAlign: 'center' },
    panel: { backgroundColor: C.ground, borderRadius: R.control, padding: S.lg, marginVertical: S.md },
    collect: { marginTop: S.md },
    checking: { flexDirection: 'row', alignItems: 'center', gap: S.md },
    token: { color: C.inkSoft, marginVertical: S.md },
    code: { marginTop: S.xs, marginBottom: S.lg },
    stats: { marginVertical: S.md },
    big: { minHeight: 56, marginBottom: S.sm },
});
