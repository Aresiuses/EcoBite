import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { C, R, S, t } from './theme';
import type { IconName } from './Button';
import { Ionicons } from '@expo/vector-icons';

interface Props extends TextInputProps {
    label?: string;       // shown above the box; use accessibilityLabel instead when there is no room
    hint?: string;
    icon?: IconName;
    right?: React.ReactNode;
}

export default function Field({ label, hint, icon, right, style, onFocus, onBlur, ...input }: Props) {
    const [focused, setFocused] = useState(false);
    return (
        <View>
            {label ? <Text style={[t.strong, s.label]}>{label}</Text> : null}
            <View style={[s.box, focused && { borderColor: C.ink }]}>
                {icon ? <Ionicons name={icon} size={20} color={C.inkSoft} style={s.icon} /> : null}
                <TextInput
                    accessibilityLabel={label}
                    placeholderTextColor={C.inkSoft}
                    selectionColor={C.action}
                    {...input}
                    onFocus={(e) => { setFocused(true); onFocus?.(e); }}
                    onBlur={(e) => { setFocused(false); onBlur?.(e); }}
                    style={[t.body, s.input, input.multiline && s.multiline, style]}
                />
                {right}
            </View>
            {hint ? <Text style={[t.small, s.hint]}>{hint}</Text> : null}
        </View>
    );
}

const s = StyleSheet.create({
    label: { marginBottom: S.xs },
    box: {
        flexDirection: 'row', alignItems: 'center', minHeight: 48, backgroundColor: C.card,
        borderWidth: 1.5, borderColor: C.field, borderRadius: R.control, overflow: 'hidden',
    },
    icon: { marginLeft: S.md },
    // The box shows focus, so the browser's own outline inside it is not needed
    input: { flex: 1, minWidth: 0, minHeight: 45, paddingHorizontal: S.md, paddingVertical: S.sm, outlineWidth: 0 },
    multiline: { minHeight: 88, textAlignVertical: 'top', paddingTop: S.md },
    hint: { color: C.inkSoft, marginTop: S.xs },
});
