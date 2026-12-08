import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AppEnv } from '../config/env.js';

export interface SupabaseAuthAdapter {
  enabled: boolean;
  signInWithPassword: (
    email: string,
    password: string,
  ) => Promise<{ supabaseUserId: string } | null>;
  createAuthUser: (
    email: string,
    password: string,
  ) => Promise<{ supabaseUserId: string }>;
  updateAuthUser: (
    supabaseUserId: string,
    updates: { password?: string; banDuration?: string },
  ) => Promise<void>;
}

export function createSupabaseAuthAdapter(env: AppEnv): SupabaseAuthAdapter {
  if (env.AUTH_PROVIDER !== 'supabase') {
    return {
      enabled: false,
      signInWithPassword: async () => null,
      createAuthUser: async () => {
        throw new Error('Supabase Auth is disabled in local auth mode.');
      },
      updateAuthUser: async () => {},
    };
  }

  const anonClient: SupabaseClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const adminClient: SupabaseClient = createClient(
    env.SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );

  return {
    enabled: true,
    async signInWithPassword(email: string, password: string) {
      const { data, error } = await anonClient.auth.signInWithPassword({
        email,
        password,
      });
      if (error || !data.user) {
        return null;
      }
      return { supabaseUserId: data.user.id };
    },
    async createAuthUser(email: string, password: string) {
      const { data, error } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error || !data.user) {
        throw new Error(error?.message || 'Failed to provision user in Supabase Auth');
      }
      return { supabaseUserId: data.user.id };
    },
    async updateAuthUser(supabaseUserId: string, updates) {
      const payload: { password?: string; ban_duration?: string } = {};
      if (updates.password) payload.password = updates.password;
      if (updates.banDuration) payload.ban_duration = updates.banDuration;
      const { error } = await adminClient.auth.admin.updateUserById(
        supabaseUserId,
        payload,
      );
      if (error) {
        throw new Error(error.message);
      }
    },
  };
}
