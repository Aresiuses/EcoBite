// UC-S05 / UC-S06: The QR pass the vendor scans at the counter.
import React from 'react';
import { Text, View } from 'react-native';
import { formatDeadline } from '../utils';
import TapauOfferButton from '../../tapau/components/TapauOfferButton';
import { ReserveBlock } from '../../tapau/reserveBlock';
import { Button, CardLabel, QrPanel, S, Sheet, Tag, t } from '../../../ui';

export interface QrPass {
    qrToken: string;
    itemName: string;
    stallName: string;
    hub: string;
    expiresAt: string;
}

interface Props {
    pass: QrPass | null;
    onClose: () => void;
    onTapau?: () => void; // v1.3: offer to bring meals back for others
    tapauBlock?: ReserveBlock | null; // why that is locked right now
    onOpenPasses?: () => void;
}

export default function QrPassModal({ pass, onClose, onTapau, tapauBlock = null, onOpenPasses }: Props) {
    return (
        <Sheet visible={!!pass} onClose={onClose} tone="tray">
            {pass ? (
                <>
                    <CardLabel icon="ticket" label="Your Pickup Pass" right={<Tag tone="onTray" label="Reserved by you" />} />
                    <Text style={t.title}>{pass.itemName}</Text>
                    <Text style={t.body}>{pass.stallName}{pass.hub ? `, ${pass.hub}` : ''}</Text>

                    <QrPanel value={pass.qrToken} code={`Code: ${pass.qrToken.slice(0, 8).toUpperCase()}`} />

                    <Text style={[t.title, { textAlign: 'center' }]}>Collect before {formatDeadline(pass.expiresAt)}</Text>
                    <Text style={[t.body, { textAlign: 'center', marginTop: S.xs }]}>
                        Show this to the vendor. Bring your own container for bonus eco-points!
                    </Text>

                    <View style={{ gap: S.sm, marginTop: S.lg }}>
                        <Button label="Done" onPress={onClose} />
                        {onTapau ? <TapauOfferButton block={tapauBlock} onPress={onTapau} onOpenPasses={onOpenPasses} /> : null}
                    </View>
                </>
            ) : null}
        </Sheet>
    );
}
