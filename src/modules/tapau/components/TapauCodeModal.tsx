import React from 'react';
import { Modal, Text, TouchableOpacity, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { ts } from '../styles';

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
        <Modal visible={!!code} transparent animationType="slide" onRequestClose={onClose}>
            <View style={ts.backdrop}>
                {code ? (
                    <View style={ts.sheet}>
                        <Text style={[ts.kicker, { textAlign: 'center' }]}>{kicker}</Text>
                        <Text style={[ts.title, { textAlign: 'center' }]}>{title}</Text>
                        <View style={ts.qrBox}><QRCode value={code} size={200} /></View>
                        <Text style={ts.code}>{code}</Text>
                        <Text style={[ts.body, { textAlign: 'center' }]}>{hint}</Text>
                        <TouchableOpacity style={ts.btn} onPress={onClose}><Text style={ts.btnText}>Done</Text></TouchableOpacity>
                    </View>
                ) : null}
            </View>
        </Modal>
    );
}
