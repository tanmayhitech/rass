import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { storeService } from './storeService';
import { orderService } from './orderService';
import { couponService } from './couponService';

// Dedicated Realtime broadcast and Postgres changes channel
const CHANNEL_NAME = 'rass-live-sync-v1';

let channel: ReturnType<typeof supabase.channel> | null = null;
let isInitialized = false;

export function initRealtimeSync(): () => void {
  if (isInitialized || !isSupabaseConfigured || typeof window === 'undefined') {
    return () => {};
  }

  try {
    channel = supabase.channel(CHANNEL_NAME, {
      config: {
        broadcast: { ack: false, self: false },
      },
    });

    // 1. Listen for cross-device broadcast signals
    channel.on('broadcast', { event: 'catalog_sync' }, async () => {
      console.log('[RealtimeSync] Cross-device catalog update signal received');
      await storeService.syncWithSupabase();
    });

    channel.on('broadcast', { event: 'order_sync' }, async () => {
      console.log('[RealtimeSync] Cross-device order update signal received');
      await orderService.syncWithSupabase();
    });

    channel.on('broadcast', { event: 'coupon_sync' }, async () => {
      console.log('[RealtimeSync] Cross-device coupon update signal received');
      await couponService.syncWithSupabase();
    });

    // 2. Listen for PostgreSQL table changes directly
    channel
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, async () => {
        console.log('[RealtimeSync] Database products change detected');
        await storeService.syncWithSupabase();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inventory_items' }, async () => {
        console.log('[RealtimeSync] Database inventory change detected');
        await storeService.syncWithSupabase();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, async () => {
        console.log('[RealtimeSync] Database orders change detected');
        await orderService.syncWithSupabase();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'coupons' }, async () => {
        console.log('[RealtimeSync] Database coupons change detected');
        await couponService.syncWithSupabase();
      });

    channel.subscribe((status) => {
      console.log(`[RealtimeSync] Channel subscription status: ${status}`);
    });

    isInitialized = true;
  } catch (err) {
    console.warn('[RealtimeSync] Failed to initialize Supabase Realtime channel:', err);
  }

  return () => {
    if (channel) {
      supabase.removeChannel(channel);
      channel = null;
      isInitialized = false;
    }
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
