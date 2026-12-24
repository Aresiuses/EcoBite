// react-native-web ships Alert.alert as an empty function, so in a browser every confirmation and error
// would silently do nothing. This draws the same pop-up with plain HTML. Android has its own in src/ui/AlertHost.tsx.
import { Alert, AlertButton, Platform } from 'react-native';

function show(title: string, message?: string, buttons?: AlertButton[]) {
    const doc = (globalThis as any).document;
    const list: AlertButton[] = buttons?.length ? buttons : [{ text: 'OK' }];
    const before = doc.activeElement;
    const dialog = doc.createElement('dialog');
    dialog.setAttribute('style', 'box-sizing:border-box;border:0;border-radius:24px;padding:24px;width:min(400px,calc(100vw - 40px));font-family:EcoBiteText_400Regular,system-ui,sans-serif;color:#123B2E');

    const add = (tag: string, text: string, style: string) => {
        const el = doc.createElement(tag);
        el.textContent = text; // textContent, never HTML: messages can contain what students typed
        el.setAttribute('style', style);
        dialog.appendChild(el);
        return el;
    };
    add('h2', title, 'font:20px/26px Fredoka_600SemiBold,system-ui,sans-serif;margin:0 0 8px');
    if (message) add('p', message, 'font-size:15px;line-height:22px;margin:0;white-space:pre-line');

    const row = add('div', '', 'display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:20px');
    const close = (button?: AlertButton) => {
        dialog.close();
        dialog.remove();
        before?.focus?.();
        button?.onPress?.();
    };
    list.forEach((b) => {
        const el = doc.createElement('button');
        el.textContent = b.text ?? 'OK';
        const look = b.style === 'cancel' ? 'background:#fff;color:#137A3B;border-color:#137A3B' : b.style === 'destructive' ? 'background:#B3261E;color:#fff' : 'background:#137A3B;color:#fff';
        el.setAttribute('style', `border:1.5px solid transparent;border-radius:14px;min-height:48px;padding:10px 18px;font:17px/22px Fredoka_600SemiBold,system-ui,sans-serif;cursor:pointer;${look}`);
        el.onclick = () => close(b);
        row.appendChild(el);
    });
    dialog.oncancel = (e: any) => { // Esc key
        e.preventDefault();
        // The sheet behind listens for the same key being let go, and would close as well
        doc.addEventListener('keyup', (up: any) => { if (up.key === 'Escape') up.stopPropagation(); }, { capture: true, once: true });
        close(list.find((b) => b.style === 'cancel') ?? (list.length === 1 ? list[0] : undefined));
    };
    doc.body.appendChild(dialog);
    dialog.showModal();
}

if (Platform.OS === 'web') {
    Alert.alert = show;
    // Browsers draw placeholders in the text colour, which makes empty boxes look filled in
    const style = (globalThis as any).document?.createElement('style');
    if (style) {
        style.textContent = '::placeholder { color: #4C6459 !important; opacity: 1; } dialog::backdrop { background: rgba(18,59,46,0.6); }';
        (globalThis as any).document.head.appendChild(style);
    }
}
