import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from '../lib/supabase'
import { withInvite } from '../lib/invite'

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [session, setSession] = useState(null)
    const [user, setUser] = useState(null)
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        supabase.auth.getSession().then((response) => {
            const nextSession = response?.data?.session ?? null
            setSession(nextSession)
            setUser(nextSession?.user ?? null)
            setLoading(false)
        })
        const result = supabase.auth.onAuthStateChange((_event, session) => {
            if (_event === 'PASSWORD_RECOVERY') {
                setSession(null)
                setUser(null)
                window.location.href = '/reset-password'
                return
            }
            setSession(session ?? null)
            setUser(session?.user ?? null)
            setLoading(false)
        })
        return () => result.data.subscription.unsubscribe()
    }, [])

    // joinCode: an invite to go back to after confirming the email.
    const signUp = async (email, password, profile, joinCode) => {
        const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: {
                emailRedirectTo: import.meta.env.VITE_APP_URL + withInvite('/login', joinCode),
                data: {
                    first_name: profile.firstName,
                    last_name: profile.lastName,
                    nickname: profile.nickname,
                    username: profile.username,
                }
            }
        })
        if (error?.code === 'user_already_exists') return { alreadyRegistered: true }
        if (error) throw error
        // Depending on its settings, Supabase reports a taken email as a user with no identities.
        return {
            alreadyRegistered: data.user?.identities?.length === 0,
            // No session means Supabase is set to confirm emails first. Otherwise they are signed in.
            needsConfirmation: !data.session,
        }
    }

    // Accepts an email or a username, with or without a leading "@".
    const signIn = async (login, password) => {
        let email = login.trim().replace(/^@/, '');
        if (!email.includes('@')) {
            const { data: found, error: lookupError } = await supabase
                .rpc('email_for_login', { p_username: email, p_password: password });
            if (lookupError) throw lookupError;
            if (!found) throw new Error('Incorrect username or password');
            email = found;
        }
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;

        // Block login if email not confirmed
        if (!data.user.email_confirmed_at) {
            await supabase.auth.signOut();
            throw new Error('Please confirm your email before logging in. Check your inbox.');
        }

        return data;
    };

    const signOut = async () => {
        const { error } = await supabase.auth.signOut()
        if (error) throw error
    }

    const resetPassword = async (email) => {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${import.meta.env.VITE_APP_URL}/reset-password`,
        })
        if (error) throw error
    }
    const resendConfirmation = async (email, joinCode) => {
        const { error } = await supabase.auth.resend({
            type: 'signup',
            email,
            options: {
                emailRedirectTo: import.meta.env.VITE_APP_URL + withInvite('/login', joinCode),
            }
        });
        if (error) throw error;
    };
    return (
        <AuthContext.Provider value={{ session, user, loading, signUp, signIn, signOut, resetPassword, resendConfirmation }}>
            {children}
        </AuthContext.Provider>
    )

}

export function useAuth() {
    const context = useContext(AuthContext)
    if (!context) throw new Error('useAuth must be used inside AuthProvider')
    return context
}
