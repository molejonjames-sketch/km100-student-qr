import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getCurrentUserProfile,
  requestInstructorAccount,
  signInWithPassword,
  signOutUser,
  type InstructorRequestPayload,
  type InstructorRequestResult,
} from '../services/dataService';
import { getSupabaseClient, isSupabaseConfigured } from '../services/supabaseClient';
import type { UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  isDemoMode: boolean;
  signIn: (email: string, password: string) => Promise<UserProfile>;
  requestInstructor: (payload: InstructorRequestPayload) => Promise<InstructorRequestResult>;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const refreshProfile = useCallback(async () => {
    try {
      const profile = await getCurrentUserProfile();
      setUser(profile);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshProfile();
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        setUser(null);
        setLoading(false);
      } else {
        void refreshProfile();
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [refreshProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    const profile = await signInWithPassword(email, password);
    setUser(profile);
    return profile;
  }, []);

  const requestInstructor = useCallback(async (payload: InstructorRequestPayload) => {
    const res = await requestInstructorAccount(payload);
    if (res.profile) {
      setUser(res.profile);
    }
    return res;
  }, []);

  const signOut = useCallback(async () => {
    await signOutUser();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isDemoMode: !isSupabaseConfigured,
        signIn,
        requestInstructor,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
