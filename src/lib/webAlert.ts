// react-native-web ships Alert.alert as an empty function, so in a browser every confirmation and error
// would silently do nothing. This draws the same pop-up with plain HTML. Phones keep the native one.
import { Alert, AlertButton, Platform } from 'react-native';

function show(title: string, message?: string, buttons?: AlertButton[]) {
    const doc = (globalThis as any).document;
    const list: AlertButton[] = buttons?.length ? buttons : [{ text: 'OK' }];
    const before = doc.activeElement;
    const dialog = doc.createElement('dialog');
    dialog.setAttribute('style', 'border:0;border-radius:14px;padding:22px;width:min(400px,calc(100vw - 40px));font-family:system-ui,sans-serif;color:#0f172a;box-shadow:0 20px 50px rgba(15,23,42,.3)');

    const add = (tag: string, text: string, style: string) => {
        const el = doc.createElement(tag);
        el.textContent = text; // textContent, never HTML: messages can contain what students typed
        el.setAttribute('style', style);
        dialog.appendChild(el);
        return el;
    };
    add('h2', title, 'font-size:18px;font-weight:700;margin:0 0 8px');
    if (message) add('p', message, 'font-size:14px;line-height:1.5;margin:0;color:#334155;white-space:pre-line');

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
        const look = b.style === 'cancel' ? 'background:#f1f5f9;color:#334155' : b.style === 'destructive' ? 'background:#dc2626;color:#fff' : 'background:#15803d;color:#fff';
        el.setAttribute('style', `border:0;border-radius:8px;padding:10px 16px;font-size:14px;font-weight:700;cursor:pointer;${look}`);
        el.onclick = () => close(b);
        row.appendChild(el);
    });
    dialog.oncancel = (e: any) => { // Esc key
        e.preventDefault();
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
        style.textContent = '::placeholder { color: #64748b !important; opacity: 1; }';
        (globalThis as any).document.head.appendChild(style);
    }
}
