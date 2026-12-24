// UC-S09: Rate the pickup experience.
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, C, Field, S, Sheet, t } from '../../../ui';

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
        <Sheet visible={visible} onClose={onClose}>
            <Text style={t.title} accessibilityRole="header">Rate your pickup</Text>
            <Text style={t.body}>{itemName}</Text>

            <View style={styles.stars}>
                {[1, 2, 3, 4, 5].map((n) => (
                    <Pressable
                        key={n} style={styles.star} onPress={() => setRating(n)}
                        accessibilityRole="button" accessibilityLabel={`${n} out of 5, ${LABELS[n]}`} accessibilityState={{ selected: n === rating }}
                    >
                        <Ionicons name={n <= rating ? 'star' : 'star-outline'} size={38} color={n <= rating ? C.ink : C.field} />
                    </Pressable>
                ))}
            </View>
            <Text style={styles.label}>{LABELS[rating]}</Text>

            <Field
                accessibilityLabel="Comment"
                placeholder="Food quality, waiting time, vendor service... (optional)"
                value={comment}
                onChangeText={setComment}
                multiline
                maxLength={300}
            />
            <Text style={styles.note}>The stall sees your stars and comment, but not your name. An EcoBite admin can see your name.</Text>

            <View style={styles.row}>
                <Button style={{ flex: 1 }} kind="outline" label="Cancel" onPress={onClose} />
                <Button
                    style={{ flex: 1 }} label="Submit" loading={submitting} disabled={rating === 0}
                    onPress={() => onSubmit(rating, comment.trim())}
                />
            </View>
        </Sheet>
    );
}

const styles = StyleSheet.create({
    stars: { flexDirection: 'row', justifyContent: 'center', marginTop: S.lg },
    star: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
    label: { ...StyleSheet.flatten(t.strong), textAlign: 'center', minHeight: 22, marginBottom: S.md },
    note: { ...StyleSheet.flatten(t.small), color: C.inkSoft, marginTop: S.sm },
    row: { flexDirection: 'row', gap: S.sm, marginTop: S.lg },
});
