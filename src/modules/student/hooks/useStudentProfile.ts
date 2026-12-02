import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { StudentProfile } from '../types';

/** Loads and saves the logged-in student's row in `profiles`. */
export function useStudentProfile() {
    const [profile, setProfile] = useState<StudentProfile | null>(null);
    const [loading, setLoading] = useState(true);

    const reload = useCallback(async () => {
        setLoading(true);
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
            setProfile(null);
            setLoading(false);
            return;
        }
        const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .single();
        if (error) console.warn('[student] load profile failed:', error.message);
        setProfile((data as StudentProfile) ?? null);
        setLoading(false);
    }, []);

    const save = useCallback(
        async (changes: Partial<StudentProfile>) => {
            if (!profile) return { error: 'No profile loaded' };
            const { data, error } = await supabase
                .from('profiles')
                .update(changes)
                .eq('id', profile.id)
                .select()
                .single();
            if (error) return { error: error.message };
            setProfile(data as StudentProfile);
            return { error: null };
        },
        [profile]
    );

    useEffect(() => {
        reload();
    }, [reload]);

    return { profile, loading, reload, save };
}
