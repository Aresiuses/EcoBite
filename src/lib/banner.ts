// EcoBite's own banner, shown instead of a phone pop-up while the app is open. (In Expo Go on Android,
// tapping a phone pop-up from the open app throws the student out to the home screen.)
// Kept free of imports so it is easy to test. src/ui/BannerHost.tsx draws it.

export interface Banner {
    id: string;                                 // a new banner with the same id replaces the old one
    kind: 'chat' | 'tapau' | 'voucher';
    title: string;
    text: string;
    runId?: string;                             // chat only
}

export const BANNER_MS = 6000;

let queue: Banner[] = [];                       // the first one is on screen, the rest wait their turn
let openRun: string | null = null;              // the chat being read right now
let opener: ((b: Banner) => void) | null = null; // set while a student is signed in
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: Banner[]) {
    const changed = next[0] !== queue[0];
    queue = next;
    if (!changed) return;
    clearTimeout(timer);
    if (queue[0]) timer = setTimeout(closeBanner, BANNER_MS);
    listeners.forEach((l) => l());
}

/** False when no student is signed in to see it, so the caller can fall back to the phone's own pop-up. */
export function showBanner(b: Banner): boolean {
    if (!opener) return false;
    if (b.runId && b.runId === openRun) return true; // already reading that chat
    set(queue.some((q) => q.id === b.id) ? queue.map((q) => (q.id === b.id ? b : q)) : [...queue, b]);
    return true;
}

export function closeBanner(): void {
    set(queue.slice(1));
}

export function openBanner(b: Banner): void {
    set(queue.filter((q) => q.id !== b.id));
    opener?.(b);
}

/** Tells the banner which chat is on screen, so it stays quiet about that one. */
export function setOpenChat(runId: string | null): void {
    openRun = runId;
    if (runId) set(queue.filter((q) => q.runId !== runId));
}

/** What a tap does. Returns the clean-up, which also clears waiting banners (e.g. on log out). */
export function onBannerOpened(fn: (b: Banner) => void): () => void {
    opener = fn;
    return () => {
        if (opener !== fn) return;
        opener = null;
        set([]);
    };
}

export function subscribeBanner(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export const currentBanner = (): Banner | null => queue[0] ?? null;

/** Turns one of EcoBite's phone notifications into a banner. Null for anything else. */
export function bannerFrom(id: string, title: string | null, body: string | null, data: unknown): Banner | null {
    const d = data as { kind?: string; runId?: string } | null | undefined;
    const kind = d?.kind === 'tapau-chat' ? 'chat' : d?.kind === 'tapau-reminder' ? 'tapau' : d?.kind === 'voucher-reminder' ? 'voucher' : null;
    if (!kind) return null;
    // Reminders planned by an older version still start with an emoji. The banner has its own icon, so leave it out
    return { id, kind, title: (title ?? 'EcoBite').replace(/^[^\p{L}\p{N}]+/u, ''), text: body ?? '', runId: kind === 'chat' ? d?.runId : undefined };
}
