import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { storeService } from './storeService';
import { orderService } from './orderService';
import { couponService } from './couponService';

// Dedicated Realtime broadcast and Postgres changes channel
const CHANNEL_NAME = 'rass-live-sync-v1';

export type RealtimeConnectionStatus = 'idle' | 'connecting' | 'connected' | 'error';

let channel: ReturnType<typeof supabase.channel> | null = null;
let isInitialized = false;
let connectionStatus: RealtimeConnectionStatus = 'idle';
let retryAttempt = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
const statusListeners = new Set<(status: RealtimeConnectionStatus) => void>();

function setConnectionStatus(next: RealtimeConnectionStatus) {
  connectionStatus = next;
  for (const listener of statusListeners) {
    try {
      listener(next);
    } catch {
      // ignore listener errors
    }
  }
}

export function getRealtimeStatus(): RealtimeConnectionStatus {
  return connectionStatus;
}

export function subscribeRealtimeStatus(listener: (status: RealtimeConnectionStatus) => void): () => void {
  statusListeners.add(listener);
  listener(connectionStatus);
  return () => statusListeners.delete(listener);
}

export function reconnectRealtime(): void {
  if (!isSupabaseConfigured || typeof window === 'undefined') return;
  retryAttempt = 0;
  isInitialized = true;
  connectChannel();
}

function connectChannel() {
  if (!isSupabaseConfigured || typeof window === 'undefined') return;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  if (channel) {
    supabase.removeChannel(channel);
    channel = null;
  }

  setConnectionStatus('connecting');
  channel = supabase.channel(CHANNEL_NAME, {
    config: {
      broadcast: { ack: false, self: false },
    },
  });

  // 1. Listen for cross-device broadcast signals
  channel.on('broadcast', { event: 'catalog_sync' }, async () => {
    await storeService.syncWithSupabase().catch((e) => console.warn('[RealtimeSync] Catalog sync failed:', e));
  });

  channel.on('broadcast', { event: 'order_sync' }, async () => {
    await orderService.syncWithSupabase().catch((e) => console.warn('[RealtimeSync] Order sync failed:', e));
  });

  channel.on('broadcast', { event: 'coupon_sync' }, async () => {
    await couponService.syncWithSupabase().catch((e) => console.warn('[RealtimeSync] Coupon sync failed:', e));
  });

  channel.on('broadcast', { event: 'home_media_sync' }, async () => {
    const { homeMediaService } = await import('./homeMediaService');
    await homeMediaService.syncWithCloud().catch((e) => console.warn('[RealtimeSync] Home media sync failed:', e));
  });

  // 2. Listen for PostgreSQL table changes directly
  channel
    .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, async () => {
      await storeService.syncWithSupabase().catch((e) => console.warn('[RealtimeSync] Products sync failed:', e));
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'inventory_items' }, async () => {
      await storeService.syncWithSupabase().catch((e) => console.warn('[RealtimeSync] Inventory sync failed:', e));
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, async () => {
      await orderService.syncWithSupabase().catch((e) => console.warn('[RealtimeSync] Orders sync failed:', e));
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'coupons' }, async () => {
      await couponService.syncWithSupabase().catch((e) => console.warn('[RealtimeSync] Coupons sync failed:', e));
    });

  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      retryAttempt = 0;
      setConnectionStatus('connected');
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      setConnectionStatus('error');
      if (isInitialized) {
        const delayMs = Math.min(30000, 2000 * Math.pow(2, Math.min(retryAttempt, 4)));
        retryAttempt += 1;
        retryTimer = setTimeout(() => {
          if (isInitialized) connectChannel();
        }, delayMs);
      }
    }
  });
}

export function initRealtimeSync(): () => void {
  if (isInitialized || !isSupabaseConfigured || typeof window === 'undefined') {
    return () => {};
  }

  isInitialized = true;
  const handleOnline = () => {
    if (isInitialized && connectionStatus !== 'connected') {
      retryAttempt = 0;
      connectChannel();
    }
  };
  const handleVisibility = () => {
    if (isInitialized && document.visibilityState === 'visible' && connectionStatus === 'error') {
      retryAttempt = 0;
      connectChannel();
    }
  };
  window.addEventListener('online', handleOnline);
  document.addEventListener('visibilitychange', handleVisibility);

  try {
    connectChannel();
  } catch (err) {
    setConnectionStatus('error');
    console.warn('[RealtimeSync] Failed to initialize Supabase Realtime channel:', err);
  }

  return () => {
    isInitialized = false;
    window.removeEventListener('online', handleOnline);
    document.removeEventListener('visibilitychange', handleVisibility);
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (channel) {
      supabase.removeChannel(channel);
      channel = null;
    }
    setConnectionStatus('idle');
  };
}

export async function broadcastCatalogChange(): Promise<void> {
  if (!channel || typeof window === 'undefined') return;
  try {
    await channel.send({
      type: 'broadcast',
      event: 'catalog_sync',
      payload: { timestamp: Date.now() },
    });
  } catch (err) {
    console.warn('[RealtimeSync] Failed to broadcast catalog change:', err);
  }
}

export async function broadcastOrderChange(): Promise<void> {
  if (!channel || typeof window === 'undefined') return;
  try {
    await channel.send({
      type: 'broadcast',
      event: 'order_sync',
      payload: { timestamp: Date.now() },
    });
  } catch (err) {
    console.warn('[RealtimeSync] Failed to broadcast order change:', err);
  }
}

export async function broadcastCouponChange(): Promise<void> {
  if (!channel || typeof window === 'undefined') return;
  try {
    await channel.send({
      type: 'broadcast',
      event: 'coupon_sync',
      payload: { timestamp: Date.now() },
    });
  } catch (err) {
    console.warn('[RealtimeSync] Failed to broadcast coupon change:', err);
  }
}

export async function broadcastHomeMediaChange(): Promise<void> {
  if (!channel || typeof window === 'undefined') return;
  try {
    await channel.send({
      type: 'broadcast',
      event: 'home_media_sync',
      payload: { timestamp: Date.now() },
    });
  } catch (err) {
    console.warn('[RealtimeSync] Failed to broadcast home media change:', err);
  }
}
