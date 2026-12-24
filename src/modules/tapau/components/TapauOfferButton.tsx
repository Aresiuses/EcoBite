// "I can tapau for others", on a pass card and in the QR pop-up. While the student is suspended, waiting or owes
// a buddy money it is locked like the Reserve button: it says why underneath, and explains more when pressed.
import React from 'react';
import { Alert, Text, View } from 'react-native';
import { Button, S, t } from '../../../ui';
import { ReserveBlock } from '../reserveBlock';

interface Props {
    block: ReserveBlock | null;
    onPress: () => void;
    onOpenPasses?: () => void; // when not already on the Pass tab
}

export default function TapauOfferButton({ block, onPress, onOpenPasses }: Props) {
    function explain() {
        if (!block) return;
        Alert.alert(
            block.kind === 'waiting' ? "You can't tapau for others yet" : block.title, block.tapauText,
            onOpenPasses ? [{ text: 'Not now', style: 'cancel' }, { text: 'Open Pass tab', onPress: onOpenPasses }] : undefined
        );
    }

    return (
        <View>
            <Button
                kind="outline" onTray icon="bag-handle-outline" label="I can tapau for others"
                unavailable={!!block} onPress={block ? explain : onPress}
            />
            {block ? <Text style={[t.small, { textAlign: 'center', marginTop: S.xs }]}>{block.tapauReason}</Text> : null}
        </View>
    );
}
