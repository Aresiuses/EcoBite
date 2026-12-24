// Pop-ups wait in line here, so two in a row are both read. src/ui/AlertHost.tsx draws them.
// If it can't, they go to the phone's own box, one at a time: Android drops the first when a second arrives.
// Kept free of imports that run, so it is easy to test.
import type { AlertButton, AlertOptions } from 'react-native';

type SystemAlert = (title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) => void;

export interface QueuedAlert {
    id: number;
    title: string;
    message?: string;
    buttons: AlertButton[];
    options?: AlertOptions;
}

let queue: QueuedAlert[] = [];
let system: SystemAlert = () => {};
let hosted = false;       // our own dialog is on the page and can draw
let withSystem = 0;       // id of the alert the phone's own box is showing
let lastId = 0;
let sheets = 0;           // goes up when a sheet opens over a pop-up
const listeners = new Set<() => void>();

function changed() {
    const first = queue[0];
    if (first && !hosted && withSystem !== first.id) {
        withSystem = first.id;
        system(
            first.title, first.message,
            first.buttons.map((b) => ({ ...b, onPress: () => closeAlert(first.id, b) })),
            { ...first.options, onDismiss: () => { closeAlert(first.id); first.options?.onDismiss?.(); } },
        );
    }
    listeners.forEach((l) => l());
}

export function setSystemAlert(fn: SystemAlert): void {
    system = fn;
}

/** Has the same arguments as Alert.alert, which it replaces. */
export function queueAlert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions): void {
    queue = [...queue, { id: ++lastId, title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }], options }];
    changed();
}

/** Does nothing when that alert is already gone, so a double tap can't answer twice. */
export function closeAlert(id: number, button?: AlertButton): void {
    if (queue[0]?.id !== id) return;
    queue = queue.slice(1);
    changed();
    button?.onPress?.();
}

/** Our dialog did not appear: give this one to the phone's own box and carry on with the next. */
export function giveToSystem(id: number): void {
    const a = queue[0];
    if (a?.id !== id) return;
    queue = queue.slice(1);
    system(a.title, a.message, a.buttons, a.options);
    changed();
}

/** What the phone's back button does: Cancel, or OK when that is all there is. Null: a choice is required. */
export function backButton({ buttons, options }: QueuedAlert): AlertButton | null {
    if (options?.cancelable === false) return null;
    return buttons.find((b) => b.style === 'cancel') ?? (buttons.length === 1 ? buttons[0] : null);
}

/** Called while our dialog is on the page. The clean-up sends anything still waiting to the phone's own box. */
export function hostAlerts(): () => void {
    hosted = true;
    changed();
    return () => {
        hosted = false;
        changed();
    };
}

/** A sheet is a new window that would cover a pop-up, so the pop-up has to be opened again above it. */
export function sheetOpened(): void {
    if (!queue.length) return;
    sheets++;
    changed();
}

export function subscribeAlerts(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export const currentAlert = (): QueuedAlert | null => (hosted ? queue[0] ?? null : null);
export const openedSheets = (): number => sheets;
