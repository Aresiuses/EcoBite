// Why a student can't reserve food or start a tapau run right now, in the order the database checks it
// (tapau_check_allowed in tapau_buddy.sql): suspended, unpaid meal, waiting period. Wording only; the database decides.
import { rm, when } from './codes';
import { TapauCase, TapauStanding } from './types';

export interface ReserveBlock {
    kind: 'suspended' | 'debt' | 'waiting';
    until: string | null; // only for 'waiting': while a meal is unpaid the days have not started
    title: string;
    text: string;
    tapauReason: string;  // the short line under a locked "I can tapau for others"
    tapauText: string;    // the same explanation, about starting a run
}

export function reserveBlock(standing: TapauStanding | null | undefined, debt: TapauCase | null | undefined): ReserveBlock | null {
    if (standing?.suspended) {
        return {
            kind: 'suspended', until: null,
            title: 'Your account is suspended',
            text: "You can't reserve food after repeated missed Tapau Buddy handovers. You can send an appeal in the Pass tab.",
            tapauReason: 'Locked: your account is suspended.',
            tapauText: "You can't tapau for others after repeated missed Tapau Buddy handovers. You can send an appeal in the Pass tab.",
        };
    }
    if (debt) {
        return {
            kind: 'debt', until: null,
            title: `Pay ${debt.other_name} back first`,
            text: `You owe ${rm(debt.amount)} for a meal they collected for you. See the Pass tab for when you can reserve again.`,
            tapauReason: `Locked: pay ${debt.other_name} back ${rm(debt.amount)} first.`,
            tapauText: `You owe ${rm(debt.amount)} for a meal they collected for you. See the Pass tab for when you can tapau for others again.`,
        };
    }
    const until = standing?.no_reserve_until ?? null;
    if (until && new Date(until).getTime() > Date.now()) {
        return {
            kind: 'waiting', until,
            title: `You can reserve again on ${when(until)}`,
            text: "You missed a Tapau Buddy handover, so you can't reserve food until then.",
            tapauReason: `Locked until ${when(until)}.`,
            tapauText: `You missed a Tapau Buddy handover, so you can't tapau for others until ${when(until)}.`,
        };
    }
    return null;
}
