import React, { useState } from 'react';
import { 
  Lock, 
  Mail, 
  Eye, 
  EyeOff, 
  ArrowLeft, 
  ShieldCheck, 
  Sparkles, 
  AlertCircle,
  KeyRound,
  CheckCircle2
} from 'lucide-react';
import { authService } from '../services/authService';
import { AdminUser } from '../types';

interface AdminLoginProps {
  onLoginSuccess: (user: AdminUser) => void;
  onBackToStore: () => void;
}

export const AdminLogin: React.FC<AdminLoginProps> = ({
  onLoginSuccess,
  onBackToStore,
}) => {
  const [email, setEmail] = useState('admin@rassbyriddhima.com');
  const [password, setPassword] = useState('RassAdmin2026!');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const res = await authService.signIn(email, password);
      if (res.success && res.user) {
        onLoginSuccess(res.user);
      } else {
        setErrorMessage(res.error || 'Invalid administrative credentials.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Authentication failed. Please verify credentials.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleFillDemoCredentials = () => {
    setEmail('admin@rassbyriddhima.com');
    setPassword('RassAdmin2026!');
    setErrorMessage(null);
  };

  return (
    <div className="min-h-screen w-full bg-[#0C0B0A] text-[#E7E0DA] grid grid-cols-1 lg:grid-cols-12 relative overflow-x-hidden selection:bg-[#A783A2]/30 selection:text-white">
      {/* Subtle Top Luxury Hairline Across Full Viewport */}
      <div className="fixed top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[#8E6D87] via-[#C5A880] to-[#8E6D87] z-30 pointer-events-none" />

      {/* =====================================================================
          LEFT PANEL: FULL-HEIGHT ATELIER BRANDING & OPERATIONS OVERVIEW (LG+)
      ===================================================================== */}
      <aside className="hidden lg:flex lg:col-span-7 flex-col justify-between min-h-screen p-12 xl:p-16 bg-[#090807] border-r border-white/[0.08] relative overflow-hidden">
        {/* Ambient Mauve / Gold Architectural Glows */}
        <div
          className="absolute -top-32 -left-32 w-[520px] h-[520px] rounded-full bg-[#A783A2]/12 blur-[120px] pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-32 -right-24 w-[440px] h-[440px] rounded-full bg-[#C5A880]/10 blur-[120px] pointer-events-none"
          aria-hidden="true"
        />
        <img
          src="/elements/Mauve Layered Lotus Emblem.png"
          alt=""
          aria-hidden="true"
          className="absolute -right-24 top-1/2 -translate-y-1/2 w-[460px] h-[460px] object-contain opacity-[0.045] pointer-events-none select-none"
        />

        {/* Top Bar */}
        <div className="flex items-center justify-between relative z-10">
          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#B8B0A8] hover:text-white transition-colors py-2.5 px-4 rounded-full bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.09] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Storefront</span>
          </button>

          <span className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.18em] text-[#C5A880]/90">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>Portal Online</span>
          </span>
        </div>

        {/* Center Editorial Statement */}
        <div className="my-auto py-12 max-w-2xl relative z-10">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-8 h-[1px] bg-[#C5A880]/60" />
            <span className="text-[11px] font-mono uppercase tracking-[0.26em] text-[#C5A880]">
              Rass by Riddhima • Atelier Command
            </span>
          </div>

          <h2 className="font-editorial font-normal text-4xl xl:text-[52px] text-white leading-[1.1] tracking-[-0.015em] mb-5">
            Executive control for{' '}
            <span className="font-serif italic text-[#D5B7D0]">crafted</span>{' '}
            collections.
          </h2>

          <p className="text-sm xl:text-[15px] text-[#A29B95] leading-relaxed max-w-xl mb-10 font-sans">
            Centralized back-office workspace built for catalog governance, server-verified Razorpay fulfillment, and GST invoice orchestration.
          </p>

          {/* 3 Clean Functional Capability Tiles */}
          <div className="grid grid-cols-3 gap-4 border-t border-white/[0.08] pt-8">
            <div className="space-y-1.5 pr-2">
              <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#A783A2] block">
                01 • Catalog
              </span>
              <h3 className="text-xs font-semibold text-white tracking-wide">
                Curated Inventory
              </h3>
              <p className="text-[11.5px] text-[#88817B] leading-relaxed">
                Manage SKUs, pricing, variants, and editorial homepage showcases.
              </p>
            </div>

            <div className="space-y-1.5 px-2 border-l border-white/[0.07]">
              <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#C5A880] block">
                02 • Commerce
              </span>
              <h3 className="text-xs font-semibold text-white tracking-wide">
                Order Fulfillment
              </h3>
              <p className="text-[11.5px] text-[#88817B] leading-relaxed">
                Verify Razorpay settlements, track shipments, and issue GST invoices.
              </p>
            </div>

            <div className="space-y-1.5 pl-2 border-l border-white/[0.07]">
              <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#A783A2] block">
                03 • Security
              </span>
              <h3 className="text-xs font-semibold text-white tracking-wide">
                Audit &amp; Access
              </h3>
              <p className="text-[11.5px] text-[#88817B] leading-relaxed">
                Role-protected database controls backed by encrypted Postgres rows.
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Attribution */}
        <div className="flex items-center justify-between text-[11px] text-[#78716C] border-t border-white/[0.07] pt-5 relative z-10">
          <span className="font-mono uppercase tracking-[0.18em]">Hyderabad Atelier • Est. 2024</span>
          <span>© 2026 Rass by Riddhima. Confidential administrative interface.</span>
        </div>
      </aside>

      {/* =====================================================================
          RIGHT PANEL: FULL-HEIGHT AUTHENTICATION VAULT
      ===================================================================== */}
      <section className="lg:col-span-5 min-h-screen flex flex-col justify-between p-6 sm:p-10 lg:p-12 xl:p-14 bg-[#12100F] relative">
        {/* Top Utility Row */}
        <header className="w-full flex items-center justify-between lg:justify-end gap-3 relative z-10">
          <button
            type="button"
            onClick={onBackToStore}
            className="lg:hidden inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#A8A29E] hover:text-white transition-colors py-2 px-3.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Storefront</span>
          </button>

          <div className="inline-flex items-center gap-2 text-[11px] font-medium text-[#C5A880] bg-white/[0.03] px-3.5 py-1.5 rounded-full border border-white/[0.09]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#C5A880]" />
            <span>Restricted Operator Vault</span>
          </div>
        </header>

        {/* Form Area */}
        <main className="w-full max-w-[400px] mx-auto my-auto py-8 relative z-10">
          {/* Brand Header */}
          <div className="mb-8">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-white/[0.04] border border-white/[0.1] mb-5 text-[#C5A880] shadow-inner">
              <Lock className="w-5 h-5" />
            </div>

            <div className="flex items-baseline gap-2.5 mb-1.5">
              <h1 className="font-serif text-3xl sm:text-[34px] font-normal tracking-tight text-white">
                rass
              </h1>
              <span className="text-[10px] uppercase font-semibold tracking-[0.24em] text-[#C5A880] font-mono">
                by riddhima
              </span>
            </div>

            <p className="text-[11px] uppercase tracking-[0.22em] text-[#A783A2] font-mono font-semibold mb-3">
              Administrative Portal
            </p>
            <p className="text-xs sm:text-[13px] text-[#9E9791] leading-relaxed">
              Enter administrative credentials to access catalog management, inventory ledger, and order fulfillment.
            </p>
          </div>

          {/* Error Alert */}
          {errorMessage && (
            <div className="mb-6 p-4 rounded-xl bg-rose-950/40 border border-rose-800/50 text-rose-300 text-xs flex items-start gap-3 animate-fadeIn">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-rose-200">Authentication Denied</p>
                <p className="mt-0.5 opacity-90">{errorMessage}</p>
              </div>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Email Field */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C5A880] mb-2 font-mono">
                Administrator Email
              </label>
              <div className="relative">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="admin@rassbyriddhima.com"
                  className="w-full px-4 py-3.5 pl-11 rounded-xl border border-white/[0.12] bg-white/[0.04] focus:bg-white/[0.07] focus:outline-none focus:ring-2 focus:ring-[#A783A2]/40 focus:border-[#C5A880] transition-all text-sm text-white placeholder-stone-500"
                />
                <Mail className="w-4 h-4 text-[#8C847E] absolute left-4 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {/* Password Field */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C5A880] mb-2 font-mono">
                Security Passkey
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="••••••••••••"
                  className="w-full px-4 py-3.5 pl-11 pr-11 rounded-xl border border-white/[0.12] bg-white/[0.04] focus:bg-white/[0.07] focus:outline-none focus:ring-2 focus:ring-[#A783A2]/40 focus:border-[#C5A880] transition-all text-sm text-white placeholder-stone-500"
                />
                <KeyRound className="w-4 h-4 text-[#8C847E] absolute left-4 top-1/2 -translate-y-1/2" />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8C847E] hover:text-white p-1 transition-colors cursor-pointer"
                  aria-label={showPassword ? 'Hide passkey' : 'Show passkey'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full mt-2 py-3.5 px-6 rounded-xl bg-gradient-to-r from-[#8E6D87] to-[#A783A2] hover:brightness-110 active:scale-[0.99] text-white text-xs font-semibold uppercase tracking-[0.2em] shadow-lg shadow-[#8E6D87]/25 transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Authenticating...</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <span>Verify &amp; Enter Portal</span>
                </>
              )}
            </button>
          </form>

          {/* Quick Demo Credentials Pill */}
          <div className="mt-7 pt-6 border-t border-white/[0.08] flex items-center justify-between gap-3 flex-wrap">
            <span className="text-[11px] text-[#8C847E] font-medium">
              Demo Operations Account
            </span>
            <button
              type="button"
              onClick={handleFillDemoCredentials}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] text-[11px] text-[#EBDBC8] font-medium transition-colors cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-[#C5A880]" />
              <span>Fill Default Credentials</span>
            </button>
          </div>
        </main>

        {/* Bottom Security Footer */}
        <footer className="w-full flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#77716F] border-t border-white/[0.06] pt-4 relative z-10">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>Connected to Supabase PostgreSQL • 256-bit encrypted</span>
          </div>
          <span className="lg:hidden">© 2026 Rass by Riddhima</span>
        </footer>
      </section>
    </div>
  );
};
