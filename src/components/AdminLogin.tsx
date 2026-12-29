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
    <div className="admin-astryx-root admin-theme-dark min-h-screen w-full">
      <Theme theme={neutralTheme} mode="dark">
        <div
          className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 relative overflow-x-hidden"
          style={{
            backgroundColor: 'var(--color-background-body)',
            color: 'var(--color-text-primary)',
          }}
        >
          {/* Left Panel: Neutral Astryx Editorial Overview */}
          <aside
            className="hidden lg:flex lg:col-span-7 flex-col justify-between min-h-screen p-12 xl:p-16 relative overflow-hidden"
            style={{
              backgroundColor: 'var(--color-background-body)',
              borderRight: '1px solid var(--color-border)',
            }}
          >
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
                <Text type="supporting" size="sm" weight="medium" color="secondary">
                  Portal Online
                </Text>
              </div>
            </div>

            <div className="my-auto py-12 max-w-2xl relative z-10 space-y-6">
              <div className="space-y-3">
                <Badge variant="neutral" label="Rass by Riddhima • Admin" />
                <Heading level={1} type="display-2" weight="semibold">
                  Executive control for crafted collections.
                </Heading>
                <Text as="p" display="block" size="base" color="secondary" className="max-w-xl leading-relaxed">
                  Centralized back-office workspace built for catalog governance, server-verified Razorpay fulfillment, and GST invoice orchestration.
                </Text>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-2">
                <Card variant="default" padding={4}>
                  <div className="space-y-2">
                    <Badge variant="info" label="01 • Catalog" />
                    <Heading level={5}>Curated Inventory</Heading>
                    <Text as="p" display="block" type="supporting" size="sm" color="secondary">
                      Manage SKUs, pricing, variants, and homepage showcases.
                    </Text>
                  </div>
                </Card>

                <Card variant="default" padding={4}>
                  <div className="space-y-2">
                    <Badge variant="warning" label="02 • Commerce" />
                    <Heading level={5}>Order Fulfillment</Heading>
                    <Text as="p" display="block" type="supporting" size="sm" color="secondary">
                      Verify Razorpay settlements, shipments, and GST invoices.
                    </Text>
                  </div>
                </Card>

                <Card variant="default" padding={4}>
                  <div className="space-y-2">
                    <Badge variant="success" label="03 • Security" />
                    <Heading level={5}>Audit &amp; Access</Heading>
                    <Text as="p" display="block" type="supporting" size="sm" color="secondary">
                      Role-protected access backed by encrypted Postgres rows.
                    </Text>
                  </div>
                </Card>
              </div>
            </div>

            <div className="space-y-4 relative z-10">
              <Divider />
              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                <span>Hyderabad Atelier • Est. 2024</span>
                <span>© 2026 Rass by Riddhima</span>
              </div>
            </div>
          </aside>

          {/* Right Panel: Authentication Card */}
          <section
            className="lg:col-span-5 min-h-screen flex flex-col justify-between p-6 sm:p-10 lg:p-12 xl:p-14"
            style={{ backgroundColor: 'var(--color-background-surface)' }}
          >
            <header className="w-full flex items-center justify-between lg:justify-end gap-3">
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
                variant="neutral"
                label="Restricted Operator Vault"
                icon={<ShieldCheck className="w-3.5 h-3.5" />}
              />
            </header>

            <main className="w-full max-w-[420px] mx-auto my-auto py-8">
              <Card variant="default" padding={6} elevation="none">
                <div className="space-y-5">
                  <div className="space-y-2">
                    <div
                      className="inline-flex items-center justify-center w-10 h-10 rounded-lg mb-1"
                      style={{
                        backgroundColor: 'var(--color-background-muted)',
                        border: '1px solid var(--color-border)',
                        color: 'var(--color-icon-primary)',
                      }}
                    >
                      <Lock className="w-4 h-4" />
                    </div>

                    <div className="flex items-baseline gap-2">
                      <Heading level={2}>Rass Admin</Heading>
                      <Text type="supporting" size="sm" color="secondary">
                        by Riddhima
                      </Text>
                    </div>

                    <Text as="p" display="block" type="supporting" size="sm" color="secondary">
                      Sign in with your administrative account to manage catalog, inventory, and orders.
                    </Text>
                  </div>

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

                  <form onSubmit={handleSubmit} className="space-y-4">
                    <TextInput
                      type="email"
                      label="Administrator Email"
                      value={email}
                      onChange={(val) => setEmail(val)}
                      placeholder="admin@rassbyriddhima.com"
                      startIcon={<Mail className="w-4 h-4" />}
                      size="lg"
                      width="100%"
                      isRequired
                      autoComplete="username"
                    />

                    <div className="relative admin-passkey-input">
                      <TextInput
                        type={showPassword ? 'text' : 'password'}
                        label="Security Passkey"
                        value={password}
                        onChange={(val) => setPassword(val)}
                        placeholder="••••••••••••"
                        startIcon={<KeyRound className="w-4 h-4" />}
                        size="lg"
                        width="100%"
                        isRequired
                        autoComplete="current-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2.5 bottom-1.5 p-1 rounded-md cursor-pointer"
                        style={{ color: 'var(--color-icon-secondary)' }}
                        aria-label={showPassword ? 'Hide passkey' : 'Show passkey'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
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

                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <Text type="supporting" size="sm" color="secondary">
                      Demo Operations Account
                    </Text>
                    <Button
                      label="Fill Default"
                      variant="ghost"
                      size="sm"
                      icon={<Sparkles className="w-3.5 h-3.5" />}
                      onClick={handleFillDemoCredentials}
                    />
                  </div>
                </div>
              </Card>
            </main>

            <footer className="space-y-3">
              <Divider />
              <div
                className="w-full flex flex-col sm:flex-row items-center justify-between gap-2 text-xs"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--color-text-success)' }} />
                  <span>Connected to Supabase PostgreSQL • Encrypted</span>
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
