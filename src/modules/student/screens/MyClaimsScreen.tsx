// UC-S05/S06: Active QR passes (re-open any time).
// UC-S07: Per-claim CO2e + points summary (full dashboard lives in the Sustainability module).
// UC-S09: Claim history + rate the pickup experience.
// Cancel: give up an uncollected pass so the portion goes back to the feed.
// Fix (v1.1): reservation_feedback is one-to-one with reservations (unique reservation_id), so
// Supabase returns it as an OBJECT, not an array. Reading it as feedback[0] always gave undefined,
// so "Rate pickup" kept showing after rating. Same for reports: the screen never checked whether the
// student had already reported a meal. Both are now hidden once done.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, SectionList, StyleSheet, RefreshControl, Alert, Modal, Platform, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import QrPassModal, { QrPass } from '../components/QrPassModal';
import RatingModal from '../components/RatingModal';
import { Reservation, StudentProfile } from '../types';
import { formatDeadline, formatPrice, minutesLeft, openDirections } from '../utils';
import { ReportIncidentScreen } from '../../food-safety';
import OfferTapauModal from '../../tapau/components/OfferTapauModal';
import TapauCodeModal from '../../tapau/components/TapauCodeModal';
import TapauPanel from '../../tapau/components/TapauPanel';
import { MyTapau } from '../../tapau/types';
import {
    Button, C, Card, CardLabel, EmptyState, IconLine, IconName, LoadingCards, S, StatRow, Tag, TagRow, TimeStrip, Tone, page, t,
} from '../../../ui';

const RESERVATION_SELECT =
    '*, listings(*, vendors(stall_name, campus_hub, halal_certified)), reservation_feedback(rating, comment)';

interface Props {
    profile: StudentProfile | null;
    refreshKey: number; // bumped by the navigator after a new reservation
    onProfileChanged: () => void; // re-load profile so CO2/points totals refresh after a claim
    // v1.3 Tapau Buddy
    tapau: MyTapau;
    onTapauChanged: () => void;
    offerFor: string | null; // reservation the student wants to start a run on
    onOfferFor: (reservationId: string | null) => void;
    tapauUnread: Record<string, number>;
    onTapauChat: (runId: string) => void;
}

type FeedbackRow = { rating: number; comment: string | null };
type ReportRow = { reservation_id: string; status: string | null };

/** Works whether Supabase returns the embedded feedback as an object (one-to-one) or an array. */
function getFeedback(r: Reservation): FeedbackRow | null {
    const fb = r.reservation_feedback as FeedbackRow | FeedbackRow[] | null | undefined;
    if (!fb) return null;
    return Array.isArray(fb) ? fb[0] ?? null : fb;
}

function reportLabel(status: string | null): string {
    if (status === 'upheld') return 'Reported, upheld by admin';
    if (status === 'dismissed') return 'Reported, reviewed, no action';
    return 'Reported, under review';
}

function isActive(r: Reservation): boolean {
    return r.status === 'pending' && minutesLeft(r.pickup_deadline) >= 0;
}

function statusLabel(r: Reservation): { text: string; tone: Tone; icon: IconName } {
    if (r.status === 'claimed') return { text: 'Collected', tone: 'good', icon: 'checkmark-circle' };
    if (r.status === 'cancelled') return { text: 'Cancelled', tone: 'neutral', icon: 'remove-circle' };
    return { text: 'Not collected', tone: 'danger', icon: 'close-circle' }; // 'expired', or still 'pending' past pickup_deadline
}

export default function MyClaimsScreen({
    profile, refreshKey, onProfileChanged, tapau, onTapauChanged, offerFor, onOfferFor, tapauUnread, onTapauChat,
}: Props) {
    const [groupQrOpen, setGroupQrOpen] = useState(false);
    const openRun = tapau.hosting?.status === 'open' ? tapau.hosting : null;
    const tapauRef = useRef(tapau);
    tapauRef.current = tapau;
    const [reservations, setReservations] = useState<Reservation[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [pass, setPass] = useState<QrPass | null>(null);
    const [rateTarget, setRateTarget] = useState<Reservation | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [cancellingId, setCancellingId] = useState<string | null>(null);
    const [, setTick] = useState(0); // re-render every 30s so the 15-min pickup countdown stays fresh
    const [reportTarget, setReportTarget] = useState<Reservation | null>(null);
    const [reports, setReports] = useState<Record<string, string | null>>({}); // reservation_id -> report status
    const [covered, setCovered] = useState<Record<string, number>>({}); // v1.2: reservation_id -> Pay Forward amount

    useEffect(() => {
        const timer = setInterval(() => setTick((t) => t + 1), 30000);
        return () => clearInterval(timer);
    }, []);

    const fetchReservations = useCallback(async () => {
        if (!profile) return;
        const { data, error } = await supabase
            .from('reservations')
            .select(RESERVATION_SELECT)
            .eq('student_id', profile.id)
            .order('created_at', { ascending: false });
        if (error) console.warn('[student] fetch reservations failed:', error.message);
        else setReservations((data ?? []) as Reservation[]);

        // Which meals this student already reported (needs supabase/migrations/student_report_visibility.sql)
        const { data: reportRows, error: reportErr } = await supabase
            .from('quality_reports')
            .select('reservation_id, status')
            .eq('reporter_id', profile.id);
        if (reportErr) {
            console.warn('[student] fetch reports failed:', reportErr.message);
        } else {
            setReports((prev) => {
                const next = { ...prev };
                ((reportRows ?? []) as ReportRow[]).forEach((row) => {
                    next[row.reservation_id] = row.status ?? 'open';
                });
                return next;
            });
        }

        // v1.2: meals paid for by the Pay Forward pool
        const { data: covRows, error: covErr } = await supabase
            .from('payforward_coverage')
            .select('reservation_id, amount, status')
            .eq('student_id', profile.id)
            .neq('status', 'released');
        if (covErr) console.warn('[student] fetch Pay Forward coverage failed:', covErr.message);
        else {
            const map: Record<string, number> = {};
            ((covRows ?? []) as { reservation_id: string; amount: number }[]).forEach((c) => {
                map[c.reservation_id] = Number(c.amount);
            });
            setCovered(map);
        }

        setLoading(false);
        setRefreshing(false);
    }, [profile]);

    useEffect(() => {
        fetchReservations();
    }, [fetchReservations, refreshKey]);

    // Realtime: when the vendor scans the QR, the reservation flips to 'claimed' -> move it to history.
    useEffect(() => {
        if (!profile) return;
        const channel = supabase
            .channel(`student-reservations-${profile.id}`)
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'reservations', filter: `student_id=eq.${profile.id}` },
                (payload) => {
                    fetchReservations();
                    const row = payload.new as { id?: string; status?: string };
                    if (row.status === 'claimed') {
                        setPass(null);
                        setGroupQrOpen(false);
                        onProfileChanged();
                        // Collected by a tapau buddy: useTapau says where to meet instead
                        if (tapauRef.current.joined.some((j) => j.reservation_id === row.id)) return;
                        Alert.alert('Enjoy your meal! 🌱', 'Your claim was verified. Check your CO₂ savings below.');
                    }
                }
            )
            .subscribe();
        return () => {
            supabase.removeChannel(channel);
        };
    }, [profile, fetchReservations, onProfileChanged]);

    const sections = useMemo(() => {
        const active = reservations.filter(isActive);
        const history = reservations.filter((r) => !isActive(r));
        return [
            { title: 'Active passes', data: active },
            { title: 'History', data: history },
        ];
    }, [reservations]);

    const claimedCount = reservations.filter((r) => r.status === 'claimed').length;

    async function submitRating(rating: number, comment: string) {
        if (!rateTarget || !profile) return;
        setSubmitting(true);
        const { error } = await supabase.from('reservation_feedback').insert({
            reservation_id: rateTarget.id,
            student_id: profile.id,
            rating,
            comment: comment || null,
        });
        setSubmitting(false);
        if (error) {
            // 23505 = this pickup was already rated (e.g. from another phone): just refresh.
            if (error.code === '23505') {
                setRateTarget(null);
                fetchReservations();
                Alert.alert('Already rated', 'You have already rated this pickup.');
                return;
            }
            Alert.alert('Could not submit', error.message);
            return;
        }
        setRateTarget(null);
        fetchReservations();
        Alert.alert('Thanks!', 'Your feedback helps vendors and other students.');
    }

    function confirmCancel(r: Reservation) {
        const hosting = openRun?.reservation_id === r.id && openRun.members.length > 0;
        Alert.alert(
            'Cancel this reservation?',
            `${r.listings?.item_name ?? 'This meal'} will go back to the feed for other students.${
                hosting ? ' Your tapau run ends too, and the students who joined must collect their own meals.' : ''}`,
            [
                { text: 'Keep it', style: 'cancel' },
                { text: 'Cancel reservation', style: 'destructive', onPress: () => cancelReservation(r) },
            ]
        );
    }

    async function cancelReservation(r: Reservation) {
        setCancellingId(r.id);
        const { error } = await supabase.rpc('cancel_reservation', { p_reservation_id: r.id });
        setCancellingId(null);
        if (error) {
            Alert.alert('Could not cancel', error.message);
            return;
        }
        fetchReservations();
        onTapauChanged();
        Alert.alert('Cancelled', 'Your portion has been released for other students.');
    }

    function openPass(r: Reservation) {
        if (!r.listings) return;
        // While a run is open, the vendor must scan the group QR so everyone's meal is included
        if (openRun?.reservation_id === r.id) {
            setGroupQrOpen(true);
            return;
        }
        setPass({
            qrToken: r.qr_token,
            itemName: r.listings.item_name,
            stallName: r.listings.vendors?.stall_name ?? 'Vendor',
            hub: r.listings.vendors?.campus_hub ?? '',
            expiresAt: r.pickup_deadline,
        });
    }

    function renderItem({ item, section }: { item: Reservation; section: { title: string } }) {
        const l = item.listings;
        const date = new Date(item.claimed_at ?? item.created_at);

        if (section.title === 'Active passes') {
            const isRun = openRun?.reservation_id === item.id;
            const broughtBy = tapau.joined.find((j) => j.reservation_id === item.id && j.status === 'joined');
            return (
                <Card tone="tray">
                    <Pressable onPress={() => openPass(item)}>
                        <CardLabel icon="ticket" label="Your meal" right={<Tag tone="onTray" label="Reserved by you" />} />
                        <Text style={t.title}>{l?.item_name}</Text>
                        <Text style={[t.body, { marginBottom: S.md }]}>{l?.vendors?.stall_name}, {l?.vendors?.campus_hub}</Text>
                        <TimeStrip
                            onTray from={item.created_at} until={item.pickup_deadline}
                            note={`Collect before ${formatDeadline(item.pickup_deadline)}`}
                        />
                        {covered[item.id] || broughtBy ? (
                            <View style={{ marginTop: S.sm }}>
                                {covered[item.id] ? <IconLine icon="heart">Covered by Pay Forward, pay RM0 at the counter</IconLine> : null}
                                {broughtBy ? <IconLine icon="bag-handle">{broughtBy.host_name} is bringing this. Your own pass is a backup.</IconLine> : null}
                            </View>
                        ) : null}
                    </Pressable>
                    <View style={styles.actions}>
                        <Button icon="qr-code-outline" label={isRun ? 'Group QR' : 'Show QR'} onPress={() => openPass(item)} />
                        {!openRun && !broughtBy && minutesLeft(item.pickup_deadline) > 1 ? (
                            <Button kind="outline" onTray icon="bag-handle-outline" label="I can tapau for others" onPress={() => onOfferFor(item.id)} />
                        ) : null}
                        <View style={styles.links}>
                            <Button kind="quiet" onTray icon="location-outline" label="Directions" onPress={() => openDirections(l?.vendors?.campus_hub)} />
                            <Button kind="quietDanger" onTray label="Cancel" loading={cancellingId === item.id} onPress={() => confirmCancel(item)} />
                        </View>
                    </View>
                </Card>
            );
        }

        const status = statusLabel(item);
        const feedback = getFeedback(item);
        const reportStatus = item.id in reports ? reports[item.id] : undefined;
        const collected = item.status === 'claimed';
        return (
            <Card bitten={collected}>
                <Text style={[t.title, collected && { paddingRight: 52 }]}>{l?.item_name ?? 'Listing removed'}</Text>
                <Text style={t.body}>
                    {[l?.vendors?.stall_name, l ? formatPrice(l.discounted_price) : ''].filter(Boolean).join(', ')}
                </Text>
                <Text style={[t.small, { color: C.inkSoft }]}>
                    {date.toLocaleDateString()} {date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </Text>

                <TagRow style={{ marginTop: S.md }}>
                    <Tag label={status.text} tone={status.tone} icon={status.icon} />
                    {collected ? (
                        <>
                            <Tag icon="leaf-outline" label={item.co2_prevented_kg != null ? `${Number(item.co2_prevented_kg).toFixed(2)} kg CO₂e saved` : 'CO₂e saved'} />
                            {item.points_awarded != null ? <Tag icon="star-outline" label={`+${item.points_awarded} pts`} /> : null}
                            {item.byoc_verified ? <Tag icon="cube-outline" label="BYOC" /> : null}
                        </>
                    ) : null}
                </TagRow>
                {covered[item.id] ? <IconLine icon="heart">Paid by Pay Forward (RM{covered[item.id].toFixed(2)})</IconLine> : null}

                {collected && feedback ? (
                    <View style={{ marginTop: S.md }}>
                        <View style={{ flexDirection: 'row' }} accessible accessibilityLabel={`You rated this ${feedback.rating} out of 5`}>
                            {[1, 2, 3, 4, 5].map((n) => <Ionicons key={n} name={n <= feedback.rating ? 'star' : 'star-outline'} size={18} color={C.ink} />)}
                        </View>
                        {feedback.comment ? <Text style={t.body}>"{feedback.comment}"</Text> : null}
                    </View>
                ) : null}
                {collected && reportStatus !== undefined ? (
                    <IconLine icon="flag" color={C.cili}>{reportLabel(reportStatus)}</IconLine>
                ) : null}
                {collected && (!feedback || (reportStatus === undefined && item.listings?.vendor_id)) ? (
                    <View style={styles.actions}>
                        {!feedback ? <Button kind="outline" label="Rate pickup" onPress={() => setRateTarget(item)} /> : null}
                        {reportStatus === undefined && item.listings?.vendor_id ? (
                            <Button kind="quietDanger" label="Report food issue" onPress={() => setReportTarget(item)} />
                        ) : null}
                    </View>
                ) : null}
            </Card>
        );
    }

    if (loading) return <View style={[styles.container, styles.list]}><LoadingCards /></View>;

    return (
        <View style={styles.container}>
            <SectionList
                sections={sections}
                keyExtractor={(r) => r.id}
                contentContainerStyle={styles.list}
                stickySectionHeadersEnabled={false}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={() => {
                            setRefreshing(true);
                            fetchReservations();
                            onProfileChanged();
                            onTapauChanged();
                        }}
                    />
                }
                ListHeaderComponent={
                    <TapauPanel
                        tapau={tapau}
                        onChanged={onTapauChanged}
                        onDelivered={onProfileChanged}
                        onShowGroupQr={() => setGroupQrOpen(true)}
                        unread={tapauUnread}
                        onChat={onTapauChat}
                    />
                }
                renderSectionHeader={({ section }) => (
                    <View>
                        {/* The totals sit between the passes to use now and the meals already eaten */}
                        {section.title === 'History' ? (
                            <Card style={{ marginTop: S.md, paddingVertical: S.sm }}>
                                <StatRow label="Meals rescued" value={String(claimedCount)} />
                                <StatRow label="CO₂e saved" value={`${Number(profile?.total_co2_saved_kg ?? 0).toFixed(1)} kg`} />
                                <StatRow label="Eco-points" value={String(profile?.eco_points ?? 0)} last />
                            </Card>
                        ) : null}
                        <Text style={styles.sectionTitle} accessibilityRole="header">
                            {section.title} ({sections.find((s) => s.title === section.title)?.data.length ?? 0})
                        </Text>
                    </View>
                )}
                renderSectionFooter={({ section }) =>
                    (sections.find((s) => s.title === section.title)?.data.length ?? 0) === 0 ? (
                        section.title === 'Active passes'
                            ? <EmptyState title="No active passes." text="Reserve something from the feed!" />
                            : <EmptyState title="Your claimed meals will appear here." />
                    ) : null
                }
                renderItem={renderItem}
            />

            <QrPassModal pass={pass} onClose={() => setPass(null)} />
            <OfferTapauModal reservationId={offerFor} onClose={() => onOfferFor(null)} onOffered={onTapauChanged} />
            <TapauCodeModal
                code={groupQrOpen ? openRun?.code ?? null : null}
                kicker="Group QR"
                title={openRun ? `${openRun.members.length + 1} × ${openRun.item_name}` : ''}
                hint="Show this to the vendor once. It covers your meal and everyone who joined."
                onClose={() => setGroupQrOpen(false)}
            />
            <RatingModal
                visible={!!rateTarget}
                itemName={rateTarget?.listings?.item_name ?? ''}
                submitting={submitting}
                onSubmit={submitRating}
                onClose={() => setRateTarget(null)}
            />
            <Modal visible={!!reportTarget} animationType="slide" onRequestClose={() => setReportTarget(null)}>
                <View style={{ flex: 1, backgroundColor: C.card, paddingTop: Platform.OS === 'web' ? S.md : 44 }}>
                    <Button
                        kind="quiet" icon="arrow-back" label="Back" onPress={() => setReportTarget(null)}
                        style={{ alignSelf: 'flex-start', marginHorizontal: S.md }}
                    />
                    {reportTarget && reportTarget.listings?.vendor_id ? (
                        <ReportIncidentScreen
                            reservationId={reportTarget.id}
                            listingId={reportTarget.listing_id}
                            vendorId={reportTarget.listings.vendor_id}
                            onDone={() => {
                                // Hide "Report food issue" straight away, then sync with the database.
                                const id = reportTarget.id;
                                setReports((prev) => ({ ...prev, [id]: 'open' }));
                                setReportTarget(null);
                                fetchReservations();
                            }}
                        />
                    ) : null}
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: C.ground },
    list: { ...page, padding: S.lg, paddingBottom: S.xxl },
    sectionTitle: { ...StyleSheet.flatten(t.title), marginTop: S.xs, marginBottom: S.md },
    actions: { gap: S.sm, marginTop: S.lg },
    links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
});
