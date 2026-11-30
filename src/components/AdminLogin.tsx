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
    <div className="min-h-screen bg-[#0F0E0D] text-[#E7E0DA] flex flex-col justify-between items-center px-4 py-8 relative selection:bg-[#8E6D87]/30 selection:text-white">
      
      {/* Background Subtle Gradient Accents */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-96 bg-gradient-to-b from-[#8E6D87]/20 via-[#C5A880]/10 to-transparent pointer-events-none rounded-b-[40px] blur-3xl" />

      {/* Top Header / Back Button */}
      <header className="w-full max-w-5xl flex items-center justify-between z-10">
        <button
          onClick={onBackToStore}
          className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#A8A29E] hover:text-white transition-colors py-2 px-3.5 rounded-full hover:bg-white/[0.06] border border-white/[0.08]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to Storefront</span>
        </button>

        <div className="flex items-center gap-2 text-xs font-medium text-[#C5A880] bg-white/[0.04] backdrop-blur-md px-3.5 py-1.5 rounded-full border border-white/[0.08]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#C5A880]" />
          <span>Restricted Operator Vault</span>
        </div>
      </header>

      {/* Central Login Card */}
      <main className="w-full max-w-md my-auto py-8 z-10">
        <div className="bg-[#181615] rounded-3xl shadow-2xl shadow-black/60 border border-white/[0.09] p-8 sm:p-10 relative overflow-hidden backdrop-blur-xl">
          
          {/* Subtle Mauve Top Border Highlight */}
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#8E6D87] via-[#C5A880] to-[#8E6D87]" />

          {/* Brand Header */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/[0.04] border border-white/[0.08] mb-4 text-[#C5A880] shadow-inner">
              <Lock className="w-6 h-6" />
            </div>
            
            <h1 className="font-serif text-3xl font-normal tracking-tight text-white mb-1.5">
              rass
            </h1>
            <p className="text-[10px] uppercase font-semibold tracking-[0.25em] text-[#C5A880] font-mono">
              by riddhima • administrative portal
            </p>
            <p className="text-xs text-[#A8A29E] mt-3">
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
              <label className="block text-xs font-semibold uppercase tracking-[0.1em] text-[#C5A880] mb-2 font-mono">
                Administrator Email
              </label>
              <div className="relative">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="admin@rassbyriddhima.com"
                  className="w-full px-4 py-3 pl-11 rounded-xl border border-white/[0.12] bg-white/[0.04] focus:bg-white/[0.07] focus:outline-none focus:ring-2 focus:ring-[#8E6D87]/40 focus:border-[#C5A880] transition-all text-sm text-white placeholder-stone-500"
                />
                <Mail className="w-4 h-4 text-[#8C847E] absolute left-4 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {/* Password Field */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-semibold uppercase tracking-[0.1em] text-[#C5A880] font-mono">
                  Security Passkey
                </label>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="••••••••••••"
                  className="w-full px-4 py-3 pl-11 pr-11 rounded-xl border border-white/[0.12] bg-white/[0.04] focus:bg-white/[0.07] focus:outline-none focus:ring-2 focus:ring-[#8E6D87]/40 focus:border-[#C5A880] transition-all text-sm text-white placeholder-stone-500"
                />
                <KeyRound className="w-4 h-4 text-[#8C847E] absolute left-4 top-1/2 -translate-y-1/2" />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8C847E] hover:text-white p-1 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full mt-2 py-3.5 px-6 rounded-xl bg-gradient-to-r from-[#8E6D87] to-[#A27B9B] hover:brightness-110 active:scale-[0.99] text-white text-xs font-semibold uppercase tracking-[0.2em] shadow-lg shadow-[#8E6D87]/20 transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Authenticating...</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <span>Verify & Enter Portal</span>
                </>
              )}
            </button>
          </form>

          {/* Quick Demo Credentials Pill */}
          <div className="mt-6 pt-6 border-t border-white/[0.08] text-center">
            <p className="text-[11px] text-[#8C847E] mb-2 font-medium">
              Demo Operations Account
            </p>
            <button
              type="button"
              onClick={handleFillDemoCredentials}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] text-[11px] text-[#EBDBC8] font-medium transition-colors cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-[#B49A6C]" />
              <span>Fill Default Admin Credentials</span>
            </button>
          </div>
        </div>

        {/* Security Assurance Badge */}
        <div className="flex items-center justify-center gap-2 text-[11px] text-[#77716F] mt-6">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Connected to Supabase PostgreSQL • 256-bit encrypted</span>
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-5xl text-center text-[11px] text-[#77716F] z-10 py-2">
        <p>© 2026 Rass by Riddhima. Confidential administrative interface.</p>
      </footer>
    </div>
  );
};
