import { supabase } from './sync';

const VAPID_PUBLIC = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

export interface ReminderTimes { habit_time: string | null; exam_time: string | null; todo_time: string | null; review_time: string | null }
export const DEFAULT_TIMES: ReminderTimes = { habit_time: '21:00', exam_time: '18:00', todo_time: '07:30', review_time: '19:00' };

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!VAPID_PUBLIC;
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

function urlB64ToUint8Array(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** The service worker only runs in the built app (Netlify / npm run preview), not in `npm run dev`. */
async function registration() {
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
  if (!reg) throw new Error('Service Worker nicht aktiv. Erinnerungen gehen nur in der installierten App (Netlify), nicht im Dev-Server.');
  return reg;
}

export async function currentSubscription() {
  if (!pushSupported()) return null;
  try {
    return await (await registration()).pushManager.getSubscription();
  } catch {
    return null;
  }
}

async function save(sub: PushSubscription, times: ReminderTimes) {
  const j = sub.toJSON();
  const { error } = await supabase!.from('push_subscriptions').upsert(
    { endpoint: j.endpoint, p256dh: j.keys!.p256dh, auth: j.keys!.auth, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, ...times, updated_at: new Date().toISOString() },
    { onConflict: 'endpoint' },
  );
  if (error) throw new Error(error.message);
}

/** Must be called directly from a tap (iOS requires a user gesture for the permission prompt). */
export async function enablePush(times: ReminderTimes = DEFAULT_TIMES) {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Mitteilungen wurden nicht erlaubt.');
  const reg = await registration();
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(VAPID_PUBLIC!) }));
  await save(sub, times);
  return sub;
}

export async function updateTimes(sub: PushSubscription, times: ReminderTimes) {
  await save(sub, times);
}

export async function loadTimes(sub: PushSubscription): Promise<ReminderTimes | null> {
  const { data } = await supabase!.from('push_subscriptions').select('habit_time,exam_time,todo_time,review_time').eq('endpoint', sub.endpoint).maybeSingle();
  return data as ReminderTimes | null;
}

export async function disablePush(sub: PushSubscription) {
  await supabase!.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}

export async function sendTestPush() {
  const { data, error } = await supabase!.functions.invoke('reminders', { body: { test: true } });
  if (error) throw new Error(error.message);
  return data as { devices: number; results: number[] };
}
