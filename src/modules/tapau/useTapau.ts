// Live Tapau Buddy state for the signed-in student. Used once, in StudentNavigator,
// so the "your meal is on its way" alerts work on every tab.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { showBanner } from '../../lib/banner';
import { supabase } from '../../lib/supabase';
import { when } from './codes';
import { notifyChat, onChatNoticeTapped } from './chatNotice';
import { clearTapauReminders, syncTapauReminders } from './reminders';
import { ChatTarget, EMPTY_TAPAU, MyTapau, TapauRun } from './types';

type MemberRow = { id: string; run_id: string; status: string; case_status: string | null; case_outcome: string | null };

/** Everything the chat header needs, from whichever card this run is on. */
function chatTarget(mine: MyTapau, runId: string): ChatTarget | null {
    const h = mine.hosting;
    if (h?.run_id === runId) return { run_id: runId, title: `Your run: ${h.item_name}`, meeting_point: h.meeting_point, i_am_buddy: true };
    const j = mine.joined.find((x) => x.run_id === runId);
    if (j) return { run_id: runId, title: `${j.host_name}: ${j.item_name}`, meeting_point: j.meeting_point, i_am_buddy: false };
    const c = mine.cases.find((x) => x.run_id === runId);
    if (c) return { run_id: runId, title: `${c.other_name}: ${c.item_name}`, meeting_point: c.meeting_point, i_am_buddy: c.i_am_buddy };
    return null;
}

export function useTapau(studentId: string | null) {
    const [runs, setRuns] = useState<TapauRun[]>([]);
    const [mine, setMine] = useState<MyTapau>(EMPTY_TAPAU);
    const mineRef = useRef(mine);
    mineRef.current = mine;
    const seen = useRef<Record<string, string>>({}); // member id -> last status we alerted on
    const reminded = useRef(false); // one reminder per app start about an unanswered no-show report

    // Chat
    const [chat, setChat] = useState<ChatTarget | null>(null);
    const chatRef = useRef(chat);
    chatRef.current = chat;
    const [unread, setUnread] = useState<Record<string, number>>({});
    const [newMessage, setNewMessage] = useState(0);
    const openChat = useCallback((runId: string) => {
        const target = chatTarget(mineRef.current, runId);
        if (!target) return;
        setChat(target);
        setUnread((u) => ({ ...u, [runId]: 0 }));
    }, []);
    const closeChat = useCallback(() => setChat(null), []);
    useEffect(() => onChatNoticeTapped(openChat), [openChat]);

    const reload = useCallback(async () => {
        if (!studentId) return;
        const [r, m] = await Promise.all([supabase.rpc('list_tapau_runs'), supabase.rpc('my_tapau')]);
        if (r.error) console.warn('[tapau] load runs failed:', r.error.message);
        else setRuns((r.data ?? []) as TapauRun[]);
        if (m.error) console.warn('[tapau] load mine failed:', m.error.message);
        else {
            const next: MyTapau = { ...EMPTY_TAPAU, ...(m.data as Partial<MyTapau> | null) };
            if (mineRef.current.standing?.suspended && next.standing && !next.standing.suspended) {
                Alert.alert('Your account is active again', 'Your suspension has been lifted. Please scan the handover QR every time.');
            }
            setMine(next);
            syncTapauReminders(next);
            // There is no push while the app is closed, so say it as soon as the app opens
            const waiting = next.cases.find((c) => !c.i_am_buddy && c.status === 'waiting');
            if (waiting && !reminded.current) {
                Alert.alert("You missed a handover", `${waiting.other_name} says you didn't collect your ${waiting.item_name}. Give a reason in the Pass tab before ${when(waiting.due)}, or you can't reserve food for at least 3 days.`);
            }
            reminded.current = true;
        }
    }, [studentId]);

    useEffect(() => {
        if (!studentId) return;
        reload();

        async function onMyMeal(row: MemberRow) {
            const key = `${row.status}/${row.case_status ?? ''}`;
            if (seen.current[row.id] === key) return; // the same update can arrive twice
            seen.current[row.id] = key;
            const meal = mineRef.current.joined.find((j) => j.member_id === row.id);
            const host = meal?.host_name ?? 'Your buddy';
            if (row.case_status === 'waiting') {
                Alert.alert("Didn't collect your meal?", `${host} says you didn't show up. Give a reason in the Pass tab within 24 hours, or you can't reserve food for at least 3 days.`);
            } else if (row.case_status === 'resolved') {
                Alert.alert('Missed handover closed',
                    row.case_outcome === 'accepted' ? 'Your reason was accepted. See the Pass tab for anything left to do.'
                        : row.case_outcome === 'buddy_admitted' || row.case_outcome === 'buddy_fault' ? "It wasn't your fault. You owe nothing."
                            : "You can't reserve food for now. See the Pass tab for what to do.");
            } else if (row.case_status) {
                // given / disputed: the Pass tab shows it, no pop-up needed
            } else if (row.status === 'collected') {
                Alert.alert('Your meal is on its way 🛍️', `${host} has collected it. Meet at ${meal?.meeting_point ?? 'the meeting point'} and show your handover QR (Pass tab).`);
            } else if (row.status === 'delivered') {
                Alert.alert('Delivered ✓', 'Enjoy your meal! 🌱');
            } else if (row.status === 'missed') {
                Alert.alert('Handover missed', 'The handover QR was never scanned in time. See the Pass tab for what happens next.');
            } else if (row.status === 'left') {
                // Only say something if the buddy called it off, not if I cancelled myself
                const { data } = await supabase.from('tapau_runs').select('status').eq('id', row.run_id).maybeSingle();
                if (data?.status === 'cancelled') {
                    Alert.alert('Tapau run cancelled', `${host} can't bring your meal. It is still reserved for you: collect it yourself with your own pass, or cancel it in the Pass tab.`);
                }
            }
        }

        const channel = supabase
            .channel(`tapau-${studentId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'tapau_runs' }, () => reload())
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tapau_members', filter: `host_id=eq.${studentId}` }, () => {
                reload();
                Alert.alert('Someone joined your run 🛍️', 'You have one more meal to carry. See the Pass tab.');
            })
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tapau_members', filter: `host_id=eq.${studentId}` }, (payload) => {
                const row = payload.new as MemberRow;
                const key = `${row.status}/${row.case_status ?? ''}`;
                if (row.case_status === 'given' && seen.current[row.id] !== key) {
                    Alert.alert('A student explained', 'They told you why they missed the handover. Accept or dispute it in the Pass tab.');
                }
                seen.current[row.id] = key;
                reload();
            })
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tapau_members', filter: `student_id=eq.${studentId}` }, (payload) => {
                onMyMeal(payload.new as MemberRow);
                reload();
            })
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tapau_messages' }, (payload) => {
                const m = payload.new as { run_id: string; sender_id: string; body: string };
                const target = chatTarget(mineRef.current, m.run_id);
                if (m.sender_id === studentId || !target) return;
                setNewMessage((n) => n + 1);
                if (chatRef.current?.run_id === m.run_id) return; // already reading it
                setUnread((u) => ({ ...u, [m.run_id]: (u[m.run_id] ?? 0) + 1 }));
                // App open: our own banner, which also works when phone notifications are switched off
                const shown = AppState.currentState === 'active'
                    && showBanner({ id: `tapau-chat-${m.run_id}`, kind: 'chat', title: target.title, text: m.body, runId: m.run_id });
                if (!shown) notifyChat(m.run_id, m.body);
            })
            .subscribe();

        // Runs also close by time, with no database change to listen for
        const timer = setInterval(reload, 30000);
        return () => {
            supabase.removeChannel(channel);
            clearInterval(timer);
            clearTapauReminders(); // logged out (closing the app does not run this, so reminders stay)
        };
    }, [studentId, reload]);

    return { runs, mine, reload, chat, openChat, closeChat, unread, newMessage };
}
