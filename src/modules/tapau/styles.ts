import { StyleSheet } from 'react-native';

export const T = {
    purple: '#6d28d9', purpleLight: '#f5f3ff', purpleBorder: '#ddd6fe',
    green: '#16a34a', red: '#dc2626', text: '#0f172a', muted: '#64748b', border: '#e2e8f0',
};

/** Shared look for the Tapau Buddy cards and sheets. */
export const ts = StyleSheet.create({
    card: { backgroundColor: T.purpleLight, borderWidth: 1, borderColor: T.purpleBorder, borderRadius: 12, padding: 14, marginBottom: 12 },
    kicker: { fontSize: 11, fontWeight: '800', color: T.purple, letterSpacing: 0.6 },
    title: { fontSize: 16, fontWeight: '800', color: T.text, marginTop: 2 },
    body: { fontSize: 13, color: '#334155', marginTop: 4 },
    small: { fontSize: 12, color: T.muted, marginTop: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    btn: { backgroundColor: T.purple, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', marginTop: 12 },
    btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
    chat: { borderWidth: 1, borderColor: T.purple, backgroundColor: '#fff', borderRadius: 10, paddingVertical: 11, alignItems: 'center', marginTop: 12 },
    chatText: { color: T.purple, fontWeight: '700', fontSize: 14 },
    ghost: { paddingVertical: 10, alignItems: 'center', marginTop: 4 },
    ghostText: { color: T.muted, fontWeight: '700', fontSize: 13 },
    danger: { color: T.red, fontWeight: '700', fontSize: 12 },
    backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24 },
    input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 11, fontSize: 14, color: T.text, marginTop: 8 },
    qrBox: { alignSelf: 'center', padding: 16, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: T.border, marginVertical: 16 },
    code: { textAlign: 'center', fontSize: 18, fontWeight: '800', letterSpacing: 1.5, color: T.purple },
    member: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: T.purpleBorder },
    memberName: { fontSize: 14, fontWeight: '700', color: T.text },
});
