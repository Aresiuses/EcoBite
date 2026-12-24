// Draws the in-app banner (src/lib/banner.ts) over the top of the app. Sheets are separate windows on a
// phone, so each open sheet draws it too: otherwise a message would stay hidden behind the sheet.
import React, { useSyncExternalStore } from 'react';
import { Platform, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Banner, closeBanner, currentBanner, openBanner, subscribeBanner } from '../lib/banner';
import type { IconName } from './Button';
import { C, R, S, page, t } from './theme';

const ICONS: Record<Banner['kind'], IconName> = { chat: 'chatbubble-ellipses', tapau: 'bag-handle', voucher: 'gift' };
const TOP = Platform.OS === 'web' ? 0 : Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 50; // clear of the status bar

/** closeSheet: given by a sheet, which has to be gone before the chat or tab behind it can open. */
export default function BannerHost({ closeSheet }: { closeSheet?: () => void }) {
    const b = useSyncExternalStore(subscribeBanner, currentBanner, currentBanner);
    if (!b) return null;
    const open = () => {
        if (!closeSheet) return openBanner(b);
        closeSheet();
        setTimeout(() => openBanner(b), 400); // an iPhone can't open a window while another is still closing
        closeBanner();
    };
    return (
        <View style={s.wrap} pointerEvents="box-none">
            <View style={s.banner} accessibilityLiveRegion="polite">
                <Pressable style={({ pressed }) => [s.open, pressed && { opacity: 0.75 }]} onPress={open} accessibilityRole="button">
                    <Ionicons name={ICONS[b.kind]} size={22} color={C.card} />
                    <View style={{ flex: 1 }}>
                        <Text style={[t.strong, s.text]} numberOfLines={2}>{b.title}</Text>
                        <Text style={[t.small, s.text]} numberOfLines={3}>{b.text}</Text>
                    </View>
                </Pressable>
                <Pressable style={({ pressed }) => [s.close, pressed && { opacity: 0.6 }]} onPress={closeBanner} accessibilityRole="button" accessibilityLabel="Close message">
                    <Ionicons name="close" size={22} color={C.card} />
                </Pressable>
            </View>
        </View>
    );
}

const s = StyleSheet.create({
    wrap: { position: 'absolute', top: TOP, left: 0, right: 0, zIndex: 10, padding: S.sm },
    // The light edge keeps it apart from dark chat bubbles and the backdrop of a sheet
    banner: { ...page, flexDirection: 'row', backgroundColor: C.ink, borderRadius: R.card, borderWidth: 1, borderColor: C.line },
    open: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: S.md, padding: S.md, paddingRight: 0, minHeight: 56 },
    text: { color: C.card },
    close: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
