// Which Tapau Buddy reminders should be waiting on this phone, worked out from the current state.
// Kept free of imports from React Native so it is easy to test.
import type { MyTapau } from './types';

export interface PlannedReminder { id: string; at: number; title: string; body: string }

const MIN = 60_000;
const time = (iso: string | number) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function planReminders(mine: MyTapau, now = Date.now()): PlannedReminder[] {
    const list: PlannedReminder[] = [];

    // Meals someone is bringing me
    for (const j of mine.joined) {
        if (j.case_status) continue;
        if (j.status === 'joined') {
            // Set when I join. If the app stays closed I won't hear that the food was collected, so ask me to look.
            const by = new Date(j.collect_by).getTime();
            list.push({
                id: `${j.member_id}-pickup`, at: by + MIN,
                title: `🛍️ ${j.host_name} should have your food by now`,
                body: `Open EcoBite to see when to meet at ${j.meeting_point}.`,
            });
            list.push({
                id: `${j.member_id}-check`, at: by + 25 * MIN,
                title: `Did you get your ${j.item_name}?`,
                body: `Check the Pass tab. Meet ${j.host_name} at ${j.meeting_point} and show your handover QR.`,
            });
        } else if (j.handover_by) {
            const by = new Date(j.handover_by).getTime();
            for (const left of [30, 10]) {
                list.push({
                    id: `${j.member_id}-handover-${left}`, at: by - left * MIN,
                    title: `⏰ ${left} min left to get your food`,
                    body: `Meet ${j.host_name} at ${j.meeting_point} before ${time(by)} and show your handover QR.`,
                });
            }
        }
    }

    // The run I'm carrying
    const h = mine.hosting;
    if (h?.status === 'open' && h.members.length > 0) {
        const by = new Date(h.collect_by).getTime();
        list.push({
            id: `${h.run_id}-collect`, at: by - 5 * MIN,
            title: '⏰ 5 min left to collect the food',
            body: `Show the group QR at ${h.stall_name} before ${time(by)}. ${h.members.length === 1 ? 'Someone is' : `${h.members.length} students are`} counting on you.`,
        });
    } else if (h?.status === 'collected' && h.handover_by && h.members.some((m) => m.status === 'collected' && !m.case_status)) {
        const by = new Date(h.handover_by).getTime();
        list.push({
            id: `${h.run_id}-deliver`, at: by - 15 * MIN,
            title: '⏰ 15 min left to hand over the food',
            body: `Go to ${h.meeting_point} and scan each student's QR before ${time(by)}.`,
        });
    }

    // Missed handovers waiting for my answer
    for (const c of mine.cases) {
        const myTurn = c.i_am_buddy ? c.status === 'given' : c.status === 'waiting';
        if (!myTurn || !c.due) continue;
        const by = new Date(c.due).getTime();
        for (const hours of [12, 3]) {
            list.push({
                id: `${c.member_id}-${c.status}-${hours}h`, at: by - hours * 60 * MIN,
                title: `⚠️ ${hours} hours left to answer`,
                body: c.i_am_buddy
                    ? `Accept or dispute ${c.other_name}'s reason in the Pass tab.`
                    : `Tell ${c.other_name} why you missed the handover, or you can't reserve food for at least 3 days.`,
            });
        }
    }

    return list.filter((r) => r.at > now + 5000);
}
