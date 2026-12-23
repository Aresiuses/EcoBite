// The one shared theme. The reasons behind every value are in DESIGN.md.
// Screens must not contain hex colours or font sizes: add a token here instead.
import { StyleSheet } from 'react-native';
import { AtkinsonHyperlegibleNext_700Bold } from '@expo-google-fonts/atkinson-hyperlegible-next/700Bold';
import { Fredoka_600SemiBold } from '@expo-google-fonts/fredoka/600SemiBold';

export const C = {
    ground: '#EDF4E6',     // page background
    card: '#FFFFFF',       // things to read or act on, and always behind QR codes
    ink: '#123B2E',        // text, selected chips and tabs
    inkSoft: '#4C6459',    // secondary text
    line: '#CFDDC6',       // dividers
    field: '#7C9186',      // input borders
    action: '#137A3B',     // buttons and links
    leaf: '#199849',       // plenty of time left (never text)
    leafTint: '#D8EDCF',   // good news
    kunyit: '#F17E14',     // running out (never text)
    kunyitText: '#8A4300',
    kunyitTint: '#FFE0C7',
    tray: '#FFD966',       // a meal that is already mine
    trayTint: '#FFF6D9',
    cili: '#B3261E',       // danger
    ciliOnTray: '#8C1A14',
    ciliTint: '#FCE4E0',
    backdrop: 'rgba(18,59,46,0.6)',
};

export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const R = { tag: 6, control: 14, card: 18, sheet: 24, pill: 999 };
export const WIDE = 820; // px: from here up, sheets become centred dialogs

/** Loaded once in App.tsx. Each weight is its own family, so never set fontWeight next to these. */
export const FONT_FILES = {
    // Atkinson Hyperlegible Next with a plain 0 instead of a slashed one (DESIGN.md, section 5)
    EcoBiteText_400Regular: require('../../assets/fonts/EcoBiteText-Regular.ttf'),
    EcoBiteText_600SemiBold: require('../../assets/fonts/EcoBiteText-SemiBold.ttf'),
    EcoBiteText_700Bold: require('../../assets/fonts/EcoBiteText-Bold.ttf'),
    AtkinsonHyperlegibleNext_700Bold, // the original, slashed 0: codes only
    Fredoka_600SemiBold,
};

const F = {
    display: 'Fredoka_600SemiBold',
    regular: 'EcoBiteText_400Regular',
    semi: 'EcoBiteText_600SemiBold',
    bold: 'EcoBiteText_700Bold',
    code: 'AtkinsonHyperlegibleNext_700Bold',
};

export const t = StyleSheet.create({
    display: { fontFamily: F.display, fontSize: 28, lineHeight: 34, color: C.ink },
    title: { fontFamily: F.display, fontSize: 20, lineHeight: 26, color: C.ink },
    price: { fontFamily: F.display, fontSize: 24, lineHeight: 30, color: C.ink },
    button: { fontFamily: F.display, fontSize: 17, lineHeight: 22, color: C.ink },
    body: { fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: C.ink },
    strong: { fontFamily: F.bold, fontSize: 15, lineHeight: 22, color: C.ink },
    small: { fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: C.ink },
    smallStrong: { fontFamily: F.bold, fontSize: 13, lineHeight: 18, color: C.ink },
    /** Codes people read out or type, e.g. TH-1A2B3C. The slashed 0 can't be mistaken for the letter O. */
    code: { fontFamily: F.code, fontSize: 15, lineHeight: 22, color: C.ink },
    tab: { fontFamily: F.semi, fontSize: 12, lineHeight: 16, color: C.inkSoft },
});

/** Page content: full width on a phone, a readable column in a browser. */
export const page = { width: '100%', maxWidth: 640, alignSelf: 'center' } as const;
