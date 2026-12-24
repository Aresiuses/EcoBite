// v1.2: student "Plan" tab. Segments: Plan (subscription + refunds) · Pay Forward · Legal.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import PlanScreen from './screens/PlanScreen';
import PayForwardScreen from './screens/PayForwardScreen';
import LegalScreen from './screens/LegalScreen';
import { MembershipView } from './types';
import type { ReserveBlock } from '../tapau/reserveBlock';
import { C, SegmentsHeader } from '../../ui';

const VIEWS: { key: MembershipView; label: string }[] = [
    { key: 'plan', label: 'Plan' },
    { key: 'payforward', label: 'Pay Forward' },
    { key: 'legal', label: 'Legal' },
];

interface Props {
    initialView?: MembershipView;
    refreshKey?: number;
    block: ReserveBlock | null; // why the student can't reserve right now, if they can't
    onMembershipChanged: () => void;
}

export default function MembershipNavigator({ initialView = 'plan', refreshKey = 0, block, onMembershipChanged }: Props) {
    const [view, setView] = useState<MembershipView>(initialView);
    return (
        <View style={styles.container}>
            <SegmentsHeader items={VIEWS} value={view} onChange={setView} />
            <View style={{ flex: 1 }}>
                {view === 'plan' && <PlanScreen refreshKey={refreshKey} block={block} onChanged={onMembershipChanged} />}
                {view === 'payforward' && <PayForwardScreen refreshKey={refreshKey} />}
                {view === 'legal' && <LegalScreen />}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: C.ground },
});
