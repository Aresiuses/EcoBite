// UC-S05/S06: Active QR passes (re-open any time).
// UC-S07: Per-claim CO2e + points summary (full dashboard lives in the Sustainability module).
// UC-S09: Claim history + rate the pickup experience.
// Cancel: give up an uncollected pass so the portion goes back to the feed.
// Fix (v1.1): reservation_feedback is one-to-one with reservations (unique reservation_id), so
// Supabase returns it as an OBJECT, not an array. Reading it as feedback[0] always gave undefined,
// so "Rate pickup" kept showing after rating. Same for reports: the screen never checked whether the
// student had already reported a meal. Both are now hidden once done.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    View, Text, SectionList, StyleSheet, TouchableOpacity, RefreshControl, ActivityIndicator, Alert,
} from 'react-native';
import { supabase } from '../../../lib/supabase';
import QrPassModal, { QrPass } from '../components/QrPassModal';
import RatingModal from '../components/RatingModal';
import { COLORS } from '../constants';
import { Reservation, StudentProfile } from '../types';
import { formatDeadline, formatPrice, minutesLeft, openDirections } from '../utils';
import { Modal } from 'react-native';
import { ReportIncidentScreen } from '../../food-safety';
import OfferTapauModal from '../../tapau/components/OfferTapauModal';
import TapauCodeModal from '../../tapau/components/TapauCodeModal';
import TapauPanel from '../../tapau/components/TapauPanel';
import { MyTapau } from '../../tapau/types';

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
    if (status === 'upheld') return '🚩 Reported · upheld by admin';
    if (status === 'dismissed') return '🚩 Reported · reviewed, no action';
    return '🚩 Reported · under review';
}

function isActive(r: Reservation): boolean {
    return r.status === 'pending' && minutesLeft(r.pickup_deadline) >= 0;
}

function statusLabel(r: Reservation): { text: string; color: string } {
    if (r.status === 'claimed') return { text: 'Collected', color: COLORS.green };
    if (r.status === 'cancelled') return { text: 'Cancelled', color: COLORS.muted };
    return { text: 'Not collected', color: COLORS.red }; // 'expired', or still 'pending' past pickup_deadline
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
                <View style={[styles.card, styles.activeCard]}>
                    <TouchableOpacity style={{ flex: 1 }} onPress={() => openPass(item)}>
                        <Text style={styles.item}>{l?.item_name}</Text>
                        <Text style={styles.sub}>{l?.vendors?.stall_name} · {l?.vendors?.campus_hub}</Text>
                        <Text style={styles.deadline}>Collect before {formatDeadline(item.pickup_deadline)} ({minutesLeft(item.pickup_deadline)} min left)</Text>
                        {covered[item.id] ? (
                            <Text style={styles.covered}>💚 Covered by Pay Forward · pay RM0 at the counter</Text>
                        ) : null}
                        {broughtBy ? (
                            <Text style={styles.tapau}>🛍️ {broughtBy.host_name} is bringing this. Your own pass is a backup.</Text>
                        ) : null}
                        {!openRun && !broughtBy && minutesLeft(item.pickup_deadline) > 1 ? (
                            <TouchableOpacity onPress={() => onOfferFor(item.id)} hitSlop={6}>
                                <Text style={styles.tapau}>🛍️ I can tapau for others ›</Text>
                            </TouchableOpacity>
                        ) : null}
                    </TouchableOpacity>
                    <View style={styles.activeActions}>
                        <TouchableOpacity onPress={() => openPass(item)} hitSlop={8}>
                            <Text style={styles.showQr}>{isRun ? 'Group QR ›' : 'Show QR ›'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => openDirections(l?.vendors?.campus_hub)} hitSlop={8}>
                            <Text style={styles.directions}>📍 Directions</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={styles.cancelBtn}
                            onPress={() => confirmCancel(item)}
                            disabled={cancellingId === item.id}
                        >
                            {cancellingId === item.id ? (
                                <ActivityIndicator size="small" color={COLORS.red} />
                            ) : (
                                <Text style={styles.cancelText}>Cancel</Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </View>
            );
        }

        const status = statusLabel(item);
        const feedback = getFeedback(item);
        const reportStatus = item.id in reports ? reports[item.id] : undefined;
        return (
            <View style={styles.card}>
                <View style={{ flex: 1 }}>
                    <View style={styles.rowBetween}>
                        <Text style={styles.item}>{l?.item_name ?? 'Listing removed'}</Text>
                        <Text style={[styles.status, { color: status.color }]}>{status.text}</Text>
                    </View>
                    <Text style={styles.sub}>
                        {l?.vendors?.stall_name ?? ''} · {l ? formatPrice(l.discounted_price) : ''} ·{' '}
                        {date.toLocaleDateString()} {date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>

                    {covered[item.id] ? (
                        <Text style={styles.covered}>💚 Paid by Pay Forward (RM{covered[item.id].toFixed(2)})</Text>
                    ) : null}
                    {item.status === 'claimed' ? (
                        <Text style={styles.impact}>
                            🌍 {item.co2_prevented_kg != null ? `${Number(item.co2_prevented_kg).toFixed(2)} kg CO₂e saved` : 'CO₂e saved'}
                            {item.points_awarded != null ? `  ·  +${item.points_awarded} pts` : ''}
                            {item.byoc_verified ? '  ·  🥡 BYOC' : ''}
                        </Text>
                    ) : null}

                    {item.status === 'claimed' ? (
                        feedback ? (
                            <Text style={styles.rated}>
                                {'★'.repeat(feedback.rating)}{'☆'.repeat(5 - feedback.rating)}
                                {feedback.comment ? `  "${feedback.comment}"` : ''}
                            </Text>
                        ) : (
                            <TouchableOpacity style={styles.rateBtn} onPress={() => setRateTarget(item)}>
                                <Text style={styles.rateText}>Rate pickup</Text>
                            </TouchableOpacity>
                        )
                    ) : null}
                    {item.status === 'claimed' && reportStatus !== undefined ? (
                        <Text style={styles.reported}>{reportLabel(reportStatus)}</Text>
                    ) : item.status === 'claimed' && item.listings?.vendor_id ? (
                        <TouchableOpacity
                            style={[styles.rateBtn, { borderColor: COLORS.red, marginTop: 6 }]}
                            onPress={() => setReportTarget(item)}
                        >
                            <Text style={[styles.rateText, { color: COLORS.red }]}>Report food issue</Text>
                        </TouchableOpacity>
                    ) : null}
                </View>
            </View>
        );
    }

    if (loading) return <ActivityIndicator style={{ marginTop: 40 }} color={COLORS.green} />;

    return (
        <View style={styles.container}>
            <SectionList
                sections={sections}
                keyExtractor={(r) => r.id}
                contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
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
                    <View>
                    <TapauPanel
                        tapau={tapau}
                        onChanged={onTapauChanged}
                        onDelivered={onProfileChanged}
                        onShowGroupQr={() => setGroupQrOpen(true)}
                        unread={tapauUnread}
                        onChat={onTapauChat}
                    />
                    <View style={styles.summary}>
                        <View style={styles.stat}>
                            <Text style={styles.statValue}>{claimedCount}</Text>
                            <Text style={styles.statLabel}>Meals rescued</Text>
                        </View>
                        <View style={styles.stat}>
                            <Text style={styles.statValue}>{Number(profile?.total_co2_saved_kg ?? 0).toFixed(1)}</Text>
                            <Text style={styles.statLabel}>kg CO₂e saved</Text>
                        </View>
                        <View style={styles.stat}>
                            <Text style={styles.statValue}>{profile?.eco_points ?? 0}</Text>
                            <Text style={styles.statLabel}>Eco-points</Text>
                        </View>
                    </View>
                    </View>
                }
                renderSectionHeader={({ section }) => (
                    <Text style={styles.sectionTitle}>
                        {section.title} ({sections.find((s) => s.title === section.title)?.data.length ?? 0})
                    </Text>
                )}
                renderSectionFooter={({ section }) =>
                    (sections.find((s) => s.title === section.title)?.data.length ?? 0) === 0 ? (
                        <Text style={styles.emptyText}>
                            {section.title === 'Active passes'
                                ? 'No active passes. Reserve something from the feed!'
                                : 'Your claimed meals will appear here.'}
                        </Text>
                    ) : null
                }
                renderItem={renderItem}
            />

            <QrPassModal pass={pass} onClose={() => setPass(null)} />
            <OfferTapauModal reservationId={offerFor} onClose={() => onOfferFor(null)} onOffered={onTapauChanged} />
            <TapauCodeModal
                code={groupQrOpen ? openRun?.code ?? null : null}
                kicker="GROUP QR"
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
                <View style={{ flex: 1, backgroundColor: '#fff', paddingTop: 44 }}>
                    <TouchableOpacity onPress={() => setReportTarget(null)} style={{ paddingHorizontal: 20, paddingBottom: 8 }}>
                        <Text style={{ color: COLORS.muted, fontWeight: '700', fontSize: 15 }}>← Back</Text>
                    </TouchableOpacity>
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
    container: { flex: 1, backgroundColor: COLORS.bg },
    summary: {
        flexDirection: 'row',
        backgroundColor: COLORS.green,
        borderRadius: 14,
        paddingVertical: 16,
        marginBottom: 8,
    },
    stat: { flex: 1, alignItems: 'center' },
    statValue: { color: '#fff', fontSize: 22, fontWeight: '800' },
    statLabel: { color: COLORS.greenLight, fontSize: 11, marginTop: 2 },
    sectionTitle: { fontSize: 14, fontWeight: '800', color: '#334155', marginTop: 14, marginBottom: 8 },
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.card,
        borderRadius: 12,
        padding: 14,
        marginBottom: 10,
        borderWidth: 1,
        borderColor: COLORS.border,
    },
    activeCard: { borderColor: COLORS.green, borderWidth: 2 },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    item: { fontSize: 16, fontWeight: '700', color: COLORS.text, flexShrink: 1 },
    sub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
    deadline: { fontSize: 13, color: COLORS.red, fontWeight: '700', marginTop: 4 },
    showQr: { color: COLORS.green, fontWeight: '800', fontSize: 14 },
    directions: { color: COLORS.green, fontWeight: '700', fontSize: 12 },
    activeActions: { alignItems: 'flex-end', marginLeft: 10, gap: 10 },
    cancelBtn: {
        borderWidth: 1,
        borderColor: COLORS.red,
        borderRadius: 8,
        paddingVertical: 5,
        paddingHorizontal: 10,
        minWidth: 64,
        alignItems: 'center',
    },
    cancelText: { color: COLORS.red, fontWeight: '700', fontSize: 12 },
    status: { fontSize: 12, fontWeight: '700' },
    impact: { fontSize: 12, color: COLORS.green, fontWeight: '600', marginTop: 6 },
    rated: { fontSize: 13, color: '#f59e0b', marginTop: 6 },
    reported: { fontSize: 12, color: COLORS.red, fontWeight: '600', marginTop: 8 },
    tapau: { fontSize: 13, color: '#6d28d9', fontWeight: '700', marginTop: 6 },
    covered: { fontSize: 12, color: '#db2777', fontWeight: '700', marginTop: 4 },
    rateBtn: {
        alignSelf: 'flex-start',
        borderWidth: 1,
        borderColor: COLORS.green,
        borderRadius: 8,
        paddingVertical: 6,
        paddingHorizontal: 12,
        marginTop: 8,
    },
    rateText: { color: COLORS.green, fontWeight: '700', fontSize: 13 },
    emptyText: { color: COLORS.muted, fontSize: 13, marginBottom: 6 },
});
