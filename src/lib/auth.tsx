import type { Session } from '@supabase/supabase-js';
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';

import { clearQueryCache } from './data';
import { supabase } from './supabase';

export interface Household {
  id: string;
  name: string;
  invite_code: string;
  /** Flat savings from every paycheck (used when savings_percent is empty). */
  savings_per_check: number | null;
  /** Savings as a % of every paycheck. */
  savings_percent: number | null;
  /** 2-letter state for take-home estimates. */
  tax_state: string | null;
  /** Pre-tax retirement % taken from commission. */
  retirement_pct: number;
  /** Month (YYYY-MM-01) you took the "where you can cut" suggestions as your budget. */
  budget_help_month: string | null;
  /** Paycheck plan: 'even' (automatic) or 'mine' (your rules first). */
  plan_mode: 'even' | 'mine';
  /** Estimated commission per month before taxes: a slow and a good month. */
  commission_low: number | null;
  commission_high: number | null;
}

interface AuthState {
  session: Session | null;
  household: Household | null;
  loading: boolean;
  refreshHousehold: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [loading, setLoading] = useState(true);

  const loadHousehold = useCallback(async (s: Session | null) => {
    if (!s) {
      clearQueryCache(); // nothing from this account stays in memory
      setHousehold(null);
      return;
    }
    // RLS returns only the household this user belongs to.
    const { data } = await supabase
      .from('households')
      .select('id, name, invite_code, savings_per_check, savings_percent, tax_state, retirement_pct, budget_help_month, plan_mode, commission_low, commission_high')
      .maybeSingle();
    const h = data as Household | null;
    setHousehold(
      h
        ? {
            ...h,
            savings_per_check: h.savings_per_check == null ? null : Number(h.savings_per_check),
            savings_percent: h.savings_percent == null ? null : Number(h.savings_percent),
            retirement_pct: Number(h.retirement_pct ?? 0),
            commission_low: h.commission_low == null ? null : Number(h.commission_low),
            commission_high: h.commission_high == null ? null : Number(h.commission_high),
          }
        : null,
    );
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadHousehold(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      // Defer: Supabase recommends not awaiting queries inside this callback.
      setTimeout(() => loadHousehold(s), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadHousehold]);

  const value: AuthState = {
    session,
    household,
    loading,
    refreshHousehold: () => loadHousehold(session),
    signOut: async () => {
      clearQueryCache();
      await supabase.auth.signOut();
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
