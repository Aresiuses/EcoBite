// UC-S09: Rate the pickup experience.
import React, { useEffect, useState } from 'react';
import {
    Modal, View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator,
} from 'react-native';
import { COLORS } from '../constants';

interface Props {
    visible: boolean;
    itemName: string;
    submitting: boolean;
    onSubmit: (rating: number, comment: string) => void;
    onClose: () => void;
}

const LABELS = ['', 'Poor', 'Fair', 'Good', 'Great', 'Excellent'];

export default function RatingModal({ visible, itemName, submitting, onSubmit, onClose }: Props) {
    const [rating, setRating] = useState(0);
    const [comment, setComment] = useState('');

    useEffect(() => {
        if (visible) {
            setRating(0);
            setComment('');
        }
    }, [visible]);

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <View style={styles.backdrop}>
                <View style={styles.box}>
                    <Text style={styles.title}>Rate your pickup</Text>
                    <Text style={styles.item}>{itemName}</Text>

                    <View style={styles.stars}>
                        {[1, 2, 3, 4, 5].map((n) => (
                            <TouchableOpacity key={n} onPress={() => setRating(n)}>
                                <Text style={[styles.star, n <= rating && styles.starOn]}>★</Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                    <Text style={styles.label}>{LABELS[rating]}</Text>

                    <TextInput
                        style={styles.input}
                        placeholder="Food quality, waiting time, vendor service... (optional)"
                        value={comment}
                        onChangeText={setComment}
                        multiline
                        maxLength={300}
                    />

                    <View style={styles.row}>
                        <TouchableOpacity style={[styles.btn, styles.cancel]} onPress={onClose}>
                            <Text style={styles.cancelText}>Cancel</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.btn, styles.submit, rating === 0 && { opacity: 0.5 }]}
                            disabled={rating === 0 || submitting}
                            onPress={() => onSubmit(rating, comment.trim())}
                        >
                            {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>Submit</Text>}
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'center', padding: 24 },
    box: { backgroundColor: '#fff', borderRadius: 16, padding: 20 },
    title: { fontSize: 18, fontWeight: '800', color: COLORS.text },
    item: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
    stars: { flexDirection: 'row', justifyContent: 'center', marginTop: 16 },
    star: { fontSize: 38, color: COLORS.border, marginHorizontal: 4 },
    starOn: { color: '#f59e0b' },
    label: { textAlign: 'center', color: COLORS.muted, fontWeight: '600', height: 20, marginTop: 4 },
    input: {
        borderWidth: 1,
        borderColor: '#cbd5e1',
        borderRadius: 8,
        padding: 10,
        minHeight: 70,
        textAlignVertical: 'top',
        marginTop: 12,
        backgroundColor: COLORS.bg,
    },
    row: { flexDirection: 'row', marginTop: 16 },
    btn: { flex: 1, padding: 12, borderRadius: 8, alignItems: 'center' },
    cancel: { backgroundColor: COLORS.border, marginRight: 8 },
    cancelText: { color: '#334155', fontWeight: '700' },
    submit: { backgroundColor: COLORS.green },
    submitText: { color: '#fff', fontWeight: '700' },
});
