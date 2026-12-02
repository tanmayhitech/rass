import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { AdminUser } from '../types';

const ADMIN_STORAGE_KEY = 'rass_admin_session';

const ALLOWED_ADMIN_EMAILS = new Set([
  'admin@rassbyriddhima.com',
  'rass.admin.riddhima@gmail.com',
]);

type AuthChangeListener = (user: AdminUser | null) => void;

class AuthService {
  private currentUser: AdminUser | null = null;
  private listeners: Set<AuthChangeListener> = new Set();
  private initialized = false;

  constructor() {
    this.restoreSession();
    this.setupSupabaseListener();
  }

  private restoreSession() {
    try {
      const stored = localStorage.getItem(ADMIN_STORAGE_KEY);
      if (stored) {
        this.currentUser = JSON.parse(stored);
      }
    } catch (e) {
      this.currentUser = null;
    }
    this.initialized = true;
  }

  private setupSupabaseListener() {
    if (!isSupabaseConfigured) return;

    try {
      supabase.auth.onAuthStateChange(async (event, session) => {
        if (event === 'SIGNED_IN' && session?.user) {
          const email = String(session.user.email || '').toLowerCase();
          const appRole = String(session.user.app_metadata?.role || '').toLowerCase();
          if (appRole !== 'admin' && appRole !== 'superadmin' && !ALLOWED_ADMIN_EMAILS.has(email)) {
            return;
          }
          const user: AdminUser = {
            id: session.user.id,
            email: session.user.email || 'admin@rassbyriddhima.com',
            role: appRole === 'superadmin' ? 'superadmin' : 'admin',
            name: session.user.user_metadata?.full_name || 'Verified Administrator',
            authProvider: 'supabase',
            lastLogin: new Date().toISOString(),
          };
          this.currentUser = user;
          this.persistSession(user);
          this.notifyListeners();
        } else if (event === 'SIGNED_OUT') {
          // Only clear if the current session was backed by Supabase
          if (this.currentUser?.authProvider === 'supabase') {
            this.currentUser = null;
            this.clearSession();
            this.notifyListeners();
          }
        }
      });
    } catch (e) {
      console.warn('Supabase auth state listener error:', e);
    }
  }

  private persistSession(user: AdminUser) {
    try {
      localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(user));
    } catch (e) {
      console.error('Failed to persist admin session:', e);
    }
  }

  private clearSession() {
    try {
      localStorage.removeItem(ADMIN_STORAGE_KEY);
    } catch (e) {
      console.error('Failed to clear admin session:', e);
    }
  }

  private notifyListeners() {
    for (const listener of this.listeners) {
      try {
        listener(this.currentUser);
      } catch (e) {
        console.error('Auth listener error:', e);
      }
    }
  }

  public subscribe(listener: AuthChangeListener): () => void {
    this.listeners.add(listener);
    // Initial call
    listener(this.currentUser);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public isAuthenticated(): boolean {
    return Boolean(this.currentUser);
  }

  public getCurrentUser(): AdminUser | null {
    return this.currentUser;
  }

  public async getAccessToken(): Promise<string | null> {
    if (!isSupabaseConfigured) return null;
    try {
      const { data } = await supabase.auth.getSession();
      const session = data?.session;
      const isExpiringSoon = !session?.access_token || (session.expires_at ? session.expires_at * 1000 < Date.now() + 60_000 : false);
      if (!isExpiringSoon && session?.access_token) {
        return session.access_token;
      }

      const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
      if (!refreshErr && refreshed?.session?.access_token) {
        return refreshed.session.access_token;
      }

      // Session is expired/invalid: clear stale local admin state so login prompt appears
      if (this.currentUser) {
        this.currentUser = null;
        this.clearSession();
        this.notifyListeners();
      }
      return null;
    } catch {
      return null;
    }
  }

  public async getAuthHeaders(): Promise<Record<string, string>> {
    const token = await this.getAccessToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }

  /**
   * Primary Admin Sign In via Supabase Auth (verified JWT + role claim/allowlist)
   */
  public async signIn(emailInput: string, passwordInput: string): Promise<{ success: boolean; user?: AdminUser; error?: string }> {
    const email = emailInput.trim().toLowerCase();
    const password = passwordInput.trim();

    if (!email || !password) {
      return { success: false, error: 'Please enter both an administrative email and password.' };
    }

    if (!isSupabaseConfigured) {
      return { success: false, error: 'Authentication service is not configured.' };
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error || !data?.user) {
        return {
          success: false,
          error: error?.message || 'Invalid administrative credentials. Access restricted to authorized personnel.',
        };
      }

      const roleClaim = String(data.user.app_metadata?.role || '').toLowerCase();
      if (roleClaim !== 'admin' && roleClaim !== 'superadmin' && !ALLOWED_ADMIN_EMAILS.has(email)) {
        await supabase.auth.signOut().catch(() => {});
        return {
          success: false,
          error: 'Account does not have administrator privileges.',
        };
      }

      const user: AdminUser = {
        id: data.user.id,
        email: data.user.email || email,
        role: roleClaim === 'superadmin' ? 'superadmin' : 'admin',
        name: data.user.user_metadata?.full_name || 'Verified Administrator',
        authProvider: 'supabase',
        lastLogin: new Date().toISOString(),
      };
      this.currentUser = user;
      this.persistSession(user);
      this.notifyListeners();
      return { success: true, user };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Unable to reach authentication server.',
      };
    }
  }

  /**
   * Admin Sign Out
   */
  public async signOut(): Promise<void> {
    if (isSupabaseConfigured) {
      try {
        await supabase.auth.signOut();
      } catch (e) {
        console.warn('Error signing out of Supabase auth:', e);
      }
    }
    this.currentUser = null;
    this.clearSession();
    this.notifyListeners();
  }
}

export const authService = new AuthService();
