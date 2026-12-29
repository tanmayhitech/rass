import React, { useState } from 'react';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowLeft,
  ShieldCheck,
  Sparkles,
  KeyRound,
} from 'lucide-react';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { Heading } from '@astryxdesign/core/Heading';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { authService } from '../services/authService';
import { AdminUser } from '../types';
import './admin/admin-astryx.css';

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
    <div className="admin-astryx-root admin-theme-dark min-h-screen w-full bg-[#0C0B0A]">
      <Theme theme={neutralTheme} mode="dark">
        <div className="min-h-screen w-full bg-[#0C0B0A] text-[#E7E0DA] grid grid-cols-1 lg:grid-cols-12 relative overflow-x-hidden selection:bg-[#A783A2]/30 selection:text-white">
          {/* Subtle Top Luxury Hairline Across Full Viewport */}
          <div className="fixed top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[#8E6D87] via-[#C5A880] to-[#8E6D87] z-30 pointer-events-none" />

          {/* =================================================================
              LEFT PANEL: FULL-HEIGHT ATELIER BRANDING & OPERATIONS OVERVIEW
          ================================================================= */}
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
              <Button
                label="Return to Storefront"
                variant="secondary"
                size="sm"
                icon={<ArrowLeft className="w-3.5 h-3.5" />}
                onClick={onBackToStore}
              />

              <div className="inline-flex items-center gap-2">
                <StatusDot variant="success" label="Portal Online" isPulsing />
                <Text type="supporting" size="sm" weight="semibold" className="uppercase tracking-[0.18em] text-[#C5A880]">
                  Portal Online
                </Text>
              </div>
            </div>

            {/* Center Editorial Statement */}
            <div className="my-auto py-12 max-w-2xl relative z-10">
              <div className="flex items-center gap-3 mb-5">
                <div className="w-8 h-[1px] bg-[#C5A880]/60" />
                <Text type="supporting" size="sm" weight="semibold" className="uppercase tracking-[0.26em] text-[#C5A880] font-mono">
                  Rass by Riddhima • Atelier Command
                </Text>
              </div>

              <Heading level={1} className="font-editorial font-normal text-4xl xl:text-[52px] text-white leading-[1.1] tracking-[-0.015em] mb-5">
                Executive control for{' '}
                <span className="font-serif italic text-[#D5B7D0]">crafted</span>{' '}
                collections.
              </Heading>

              <Text as="p" display="block" size="base" color="secondary" className="leading-relaxed max-w-xl mb-10">
                Centralized back-office workspace built for catalog governance, server-verified Razorpay fulfillment, and GST invoice orchestration.
              </Text>

              {/* 3 Astryx Capability Cards */}
              <div className="grid grid-cols-3 gap-4 pt-2">
                <Card variant="muted" padding={4} className="border border-white/[0.07]">
                  <div className="space-y-1.5">
                    <Badge variant="purple" label="01 • Catalog" />
                    <Heading level={5} className="pt-1 text-white">
                      Curated Inventory
                    </Heading>
                    <Text as="p" display="block" type="supporting" size="sm" color="secondary" className="leading-relaxed">
                      Manage SKUs, pricing, variants, and editorial homepage showcases.
                    </Text>
                  </div>
                </Card>

                <Card variant="muted" padding={4} className="border border-white/[0.07]">
                  <div className="space-y-1.5">
                    <Badge variant="warning" label="02 • Commerce" />
                    <Heading level={5} className="pt-1 text-white">
                      Order Fulfillment
                    </Heading>
                    <Text as="p" display="block" type="supporting" size="sm" color="secondary" className="leading-relaxed">
                      Verify Razorpay settlements, track shipments, and issue GST invoices.
                    </Text>
                  </div>
                </Card>

                <Card variant="muted" padding={4} className="border border-white/[0.07]">
                  <div className="space-y-1.5">
                    <Badge variant="success" label="03 • Security" />
                    <Heading level={5} className="pt-1 text-white">
                      Audit &amp; Access
                    </Heading>
                    <Text as="p" display="block" type="supporting" size="sm" color="secondary" className="leading-relaxed">
                      Role-protected database controls backed by encrypted Postgres rows.
                    </Text>
                  </div>
                </Card>
              </div>
            </div>

            {/* Bottom Attribution */}
            <div className="space-y-4 relative z-10">
              <Divider />
              <div className="flex items-center justify-between text-[11px] text-[#78716C]">
                <span className="font-mono uppercase tracking-[0.18em]">Hyderabad Atelier • Est. 2024</span>
                <span>© 2026 Rass by Riddhima. Confidential administrative interface.</span>
              </div>
            </div>
          </aside>

          {/* =================================================================
              RIGHT PANEL: FULL-HEIGHT AUTHENTICATION VAULT
          ================================================================= */}
          <section className="lg:col-span-5 min-h-screen flex flex-col justify-between p-6 sm:p-10 lg:p-12 xl:p-14 bg-[#12100F] relative">
            {/* Top Utility Row */}
            <header className="w-full flex items-center justify-between lg:justify-end gap-3 relative z-10">
              <div className="lg:hidden">
                <Button
                  label="Storefront"
                  variant="secondary"
                  size="sm"
                  icon={<ArrowLeft className="w-3.5 h-3.5" />}
                  onClick={onBackToStore}
                />
              </div>

              <Badge
                variant="warning"
                label="Restricted Operator Vault"
                icon={<ShieldCheck className="w-3.5 h-3.5" />}
              />
            </header>

            {/* Form Card */}
            <main className="w-full max-w-[420px] mx-auto my-auto py-8 relative z-10">
              <Card variant="default" padding={6} elevation="med" className="space-y-6">
                {/* Brand Header */}
                <div>
                  <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-white/[0.04] border border-white/[0.1] mb-4 text-[#C5A880]">
                    <Lock className="w-5 h-5" />
                  </div>

                  <div className="flex items-baseline gap-2.5 mb-1">
                    <Heading level={2} className="font-serif text-3xl sm:text-[34px] font-normal tracking-tight text-white">
                      rass
                    </Heading>
                    <Text type="supporting" size="sm" weight="semibold" className="uppercase tracking-[0.24em] text-[#C5A880] font-mono">
                      by riddhima
                    </Text>
                  </div>

                  <Text as="p" display="block" type="supporting" size="sm" weight="semibold" className="uppercase tracking-[0.2em] text-[#D5B7D0] font-mono mb-2">
                    Administrative Portal
                  </Text>
                  <Text as="p" display="block" type="supporting" size="sm" color="secondary" className="leading-relaxed">
                    Enter administrative credentials to access catalog management, inventory ledger, and order fulfillment.
                  </Text>
                </div>

                {/* Error Banner */}
                {errorMessage && (
                  <Banner
                    status="error"
                    title="Authentication Denied"
                    description={errorMessage}
                    collapsible={false}
                    isDismissable
                    onDismiss={() => setErrorMessage(null)}
                    role="alert"
                  />
                )}

                {/* Sign-In Form */}
                <form onSubmit={handleSubmit} className="space-y-4">
                  <TextInput
                    type="email"
                    label="Administrator Email"
                    value={email}
                    onChange={(val) => setEmail(val)}
                    placeholder="admin@rassbyriddhima.com"
                    startIcon={<Mail className="w-4 h-4 text-[#8C847E]" />}
                    size="lg"
                    width="100%"
                    isRequired
                    autoComplete="username"
                  />

                  <div className="space-y-1.5">
                    <div className="relative admin-passkey-input">
                      <TextInput
                        type={showPassword ? 'text' : 'password'}
                        label="Security Passkey"
                        value={password}
                        onChange={(val) => setPassword(val)}
                        placeholder="••••••••••••"
                        startIcon={<KeyRound className="w-4 h-4 text-[#8C847E]" />}
                        size="lg"
                        width="100%"
                        isRequired
                        autoComplete="current-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2.5 bottom-2 text-[#8C847E] hover:text-white p-1 transition-colors cursor-pointer rounded-md"
                        aria-label={showPassword ? 'Hide passkey' : 'Show passkey'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="pt-1">
                    <Button
                      type="submit"
                      label={isLoading ? 'Authenticating...' : 'Verify & Enter Portal'}
                      variant="primary"
                      size="lg"
                      width="100%"
                      isLoading={isLoading}
                      icon={<Lock className="w-4 h-4" />}
                    />
                  </div>
                </form>

                <Divider />

                {/* Quick Demo Credentials Row */}
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <Text type="supporting" size="sm" color="secondary">
                    Demo Operations Account
                  </Text>
                  <Button
                    label="Fill Default Credentials"
                    variant="ghost"
                    size="sm"
                    icon={<Sparkles className="w-3.5 h-3.5 text-[#C5A880]" />}
                    onClick={handleFillDemoCredentials}
                  />
                </div>
              </Card>
            </main>

            {/* Bottom Security Footer */}
            <footer className="space-y-3 relative z-10">
              <Divider />
              <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#8C847E]">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Connected to Supabase PostgreSQL • 256-bit encrypted</span>
                </div>
                <span className="lg:hidden">© 2026 Rass by Riddhima</span>
              </div>
            </footer>
          </section>
        </div>
      </Theme>
    </div>
  );
};
