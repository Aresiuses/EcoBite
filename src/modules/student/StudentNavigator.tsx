import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import SurplusFeedScreen from './screens/SurplusFeedScreen';
import MyClaimsScreen from './screens/MyClaimsScreen';
import PreferencesScreen from './screens/PreferencesScreen';
import { useStudentProfile } from './hooks/useStudentProfile';
// Replace with the actual entry screen in src/modules/sustainability/
import SustainabilityNavigator from '../sustainability/SustainabilityNavigator';
import { SustainabilityView } from '../sustainability/types';
import MembershipNavigator from '../membership/MembershipNavigator';
import { MembershipView } from '../membership/types';
import { useMembership, usePayForwardStatus } from '../membership/hooks/useMembership';
import { loadExpiringVouchers, onVoucherReminderTapped, syncVoucherReminders } from '../sustainability/voucherReminders';
import TapauChatModal from '../tapau/components/TapauChatModal';
import { onTapauReminderTapped } from '../tapau/reminders';
import { useTapau } from '../tapau/useTapau';
import { reserveBlock } from '../tapau/reserveBlock';
import { onBannerOpened, setOpenChat } from '../../lib/banner';

export type StudentTab = 'feed' | 'passes' | 'impact' | 'plan' | 'profile';

interface Props {
    tab: StudentTab;
    onTabChange?: (tab: StudentTab) => void; // lets a screen switch the bottom tab (e.g. Feed teaser -> Ranks)
}

export default function StudentNavigator({ tab, onTabChange }: Props) {
    const [passesRefreshKey, setPassesRefreshKey] = useState(0);
    const [impactView, setImpactView] = useState<SustainabilityView>('impact');
    const [impactKey, setImpactKey] = useState(0); // a new key opens impactView again when Impact is already on screen
    const [membershipKey, setMembershipKey] = useState(0);
    const [planView, setPlanView] = useState<MembershipView>('plan');
    const { profile, loading, reload, save } = useStudentProfile();

    // v1.2: subscription gate + Pay Forward Day (re-checked whenever the tab changes)
    const { membership } = useMembership(membershipKey);
    const { status: payForward } = usePayForwardStatus(membershipKey);
    const canReserve = membership ? !membership.require_subscription || membership.active : null;

    // v1.2: voucher expiry reminders (phone notifications 2 days + 1 day before) and an in-app banner
    const [expiringVouchers, setExpiringVouchers] = useState<{ code: string; title: string; expiresAt: string }[]>([]);
    const studentId = profile?.id ?? null;
    useEffect(() => {
        if (!studentId) return;
        syncVoucherReminders(studentId);
        loadExpiringVouchers(studentId).then(setExpiringVouchers);
    }, [studentId, tab]);

    // v1.3: Tapau Buddy (live runs in my desasiswa, my own run, meals being brought to me)
    const {
        runs: tapauRuns, mine: tapau, reload: reloadTapau, chat, openChat, closeChat, unread, newMessage,
    } = useTapau(studentId);
    useEffect(() => onTapauReminderTapped(() => onTabChange?.('passes')), [onTabChange]);
    const [offerFor, setOfferFor] = useState<string | null>(null); // reservation to start a run on
    const offerTapau = useCallback((reservationId: string) => {
        setOfferFor(reservationId);
        onTabChange?.('passes');
    }, [onTabChange]);

    const onReserved = useCallback(() => {
        setPassesRefreshKey((k) => k + 1);
        setMembershipKey((k) => k + 1); // pool balance changes on Pay Forward Day
    }, []);

    // v1.1: the Desasiswa teaser on the Feed opens Impact -> Ranks directly.
    const openRanks = useCallback(() => {
        setImpactView('ranks');
        onTabChange?.('impact');
    }, [onTabChange]);

    // v1.2: open Impact -> History, where the student can show the voucher QR
    const openVouchers = useCallback(() => {
        setImpactView('history');
        setImpactKey((k) => k + 1);
        onTabChange?.('impact');
    }, [onTabChange]);

    // Tapping a reminder notification opens the vouchers
    useEffect(() => onVoucherReminderTapped(() => openVouchers()), [openVouchers]);

    // The same places, from the banner shown while the app is open
    useEffect(() => onBannerOpened((b) => {
        if (b.kind === 'chat' && b.runId) openChat(b.runId);
        else if (b.kind === 'tapau') onTabChange?.('passes');
        else if (b.kind === 'voucher') openVouchers();
    }), [openChat, onTabChange, openVouchers]);
    const chatRun = chat?.run_id ?? null;
    useEffect(() => setOpenChat(chatRun), [chatRun]);

    // Why this student can't reserve right now, if they can't (shown on Plan)
    const tapauDebt = tapau.cases.find((c) => !c.i_am_buddy && c.owes) ?? null;

    const openPlan = useCallback(() => {
        setPlanView('plan');
        onTabChange?.('plan');
    }, [onTabChange]);

    // v1.2: the Pay Forward card on the Feed opens Plan -> Pay Forward directly.
    const openPayForward = useCallback(() => {
        setPlanView('payforward');
        onTabChange?.('plan');
    }, [onTabChange]);

    // Opening Impact from the bottom bar should still land on the Impact dashboard.
    useEffect(() => {
        if (tab !== 'impact') setImpactView('impact');
        if (tab !== 'plan') setPlanView('plan'); // same for the Plan tab
    }, [tab]);

    // Refresh membership/pool whenever the student switches tabs
    useEffect(() => {
        setMembershipKey((k) => k + 1);
    }, [tab]);

    return (
        <View style={{ flex: 1 }}>
            {tab === 'feed' && (
                <SurplusFeedScreen
                    profile={profile}
                    onReserved={onReserved}
                    onOpenRanks={onTabChange ? openRanks : undefined}
                    canReserve={canReserve}
                    onOpenPlan={onTabChange ? openPlan : undefined}
                    onOpenPayForward={onTabChange ? openPayForward : undefined}
                    expiringVouchers={expiringVouchers}
                    onOpenVouchers={onTabChange ? openVouchers : undefined}
                    payForward={payForward}
                    tapauRuns={tapauRuns}
                    onTapauChanged={reloadTapau}
                    tapauWaiting={tapau.cases.find((c) => !c.i_am_buddy && c.status === 'waiting') ?? null}
                    tapauDebt={tapauDebt}
                    tapauStanding={tapau.standing}
                    onOpenPasses={onTabChange ? () => onTabChange('passes') : undefined}
                    onOfferTapau={onTabChange && !tapau.hosting ? offerTapau : undefined}
                />
            )}
            {tab === 'passes' && (
                <MyClaimsScreen
                    profile={profile}
                    refreshKey={passesRefreshKey}
                    onProfileChanged={reload}
                    tapau={tapau}
                    onTapauChanged={reloadTapau}
                    offerFor={offerFor}
                    onOfferFor={setOfferFor}
                    tapauUnread={unread}
                    onTapauChat={openChat}
                />
            )}
            {tab === 'impact' && <SustainabilityNavigator key={impactKey} studentId={profile?.id ?? null}
                                                          ecoPoints={Number(profile?.eco_points ?? 0)}
                                                          desasiswa={profile?.desasiswa ?? null}
                                                          onProfileChanged={reload}
                                                          initialView={impactView} />}
            {tab === 'plan' && (
                <MembershipNavigator
                    initialView={planView}
                    refreshKey={membershipKey}
                    block={reserveBlock(tapau.standing, tapauDebt)}
                    onMembershipChanged={() => setMembershipKey((k) => k + 1)}
                />
            )}
            <TapauChatModal target={chat} newMessage={newMessage} onClose={closeChat} />
            {tab === 'profile' && <PreferencesScreen profile={profile} loading={loading} save={save} />}
        </View>
    );
}
