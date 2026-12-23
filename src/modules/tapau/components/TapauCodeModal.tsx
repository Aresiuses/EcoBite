import React from 'react';
import { Text } from 'react-native';
import { Button, CardLabel, QrPanel, S, Sheet, t } from '../../../ui';

interface Props {
    code: string | null; // null = closed
    kicker: string;
    title: string;
    hint: string;
    onClose: () => void;
}

/** One sheet for both QR types: the group QR (for the vendor) and the handover QR (for the buddy). */
export default function TapauCodeModal({ code, kicker, title, hint, onClose }: Props) {
    return (
        <Sheet visible={!!code} onClose={onClose}>
            {code ? (
                <>
                    <CardLabel icon="bag-handle" label={kicker} />
                    <Text style={t.title}>{title}</Text>
                    <QrPanel value={code} code={code} />
                    <Text style={[t.body, { textAlign: 'center', marginBottom: S.lg }]}>{hint}</Text>
                    <Button label="Done" onPress={onClose} />
                </>
            ) : null}
        </Sheet>
    );
}
