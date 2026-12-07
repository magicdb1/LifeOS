// LifeOS reminders — Supabase Edge Function.
// Called every 15 min by pg_cron (header x-cron-secret) and by the app for a test push (user JWT).
// Reads the user's synced data from `records` and sends Web Push messages via VAPID.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildPushHTTPRequest } from 'npm:@pushforge/builder@2';
import { addDays, examReminder, habitReminder, isDue, localParts, reviewRange, reviewSummary, todoReminder, type Kind, type Payload, type Rec } from './logic.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const supa = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const VAPID = Deno.env.get('VAPID_PRIVATE_KEY')!;
const CONTACT = Deno.env.get('VAPID_SUBJECT') ?? SUPABASE_URL;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface Sub { endpoint: string; user_id: string; p256dh: string; auth: string; tz: string; habit_time: string | null; exam_time: string | null; todo_time: string | null; review_time: string | null; last_sent: Record<string, string> }

async function send(sub: Sub, payload: Payload) {
  const { endpoint, headers, body } = await buildPushHTTPRequest({
    privateJWK: VAPID,
    subscription: { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    message: { payload, adminContact: CONTACT, options: { ttl: 3600, urgency: 'normal', topic: payload.tag } },
  });
  const res = await fetch(endpoint, { method: 'POST', headers, body });
  if (res.status === 404 || res.status === 410) await supa.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); // device unsubscribed
  return res.status;
}

const PAGE = 1000; // Supabase returns at most 1000 rows per request

async function records(userId: string, tbl: string, filter: (q: any) => any = (q) => q): Promise<Rec[]> {
  const all: Rec[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await filter(supa.from('records').select('tbl,id,data').eq('user_id', userId).eq('tbl', tbl).eq('deleted', false))
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw error;
    all.push(...(data as Rec[]));
    if (data.length < PAGE) return all;
  }
}

async function build(kind: Kind, sub: Sub, today: string, tomorrow: string): Promise<Payload | null> {
  if (kind === 'habits') {
    // history too, to tell whether a streak is at risk
    const [habits, checks] = await Promise.all([records(sub.user_id, 'habits'), records(sub.user_id, 'habitChecks', (q) => q.gte('data->>date', addDays(today, -400)).lte('data->>date', today))]);
    return habitReminder(habits, checks, today);
  }
  if (kind === 'weekly' || kind === 'monthly') {
    const range = reviewRange(kind, today);
    if (!range) return null;
    const [habits, checks, todos, grades] = await Promise.all([
      records(sub.user_id, 'habits'),
      records(sub.user_id, 'habitChecks', (q) => q.gte('data->>date', addDays(range.to, -400)).lte('data->>date', range.to)),
      records(sub.user_id, 'todos', (q) => q.gte('data->>doneAt', range.from)),
      records(sub.user_id, 'grades', (q) => q.gte('data->>date', range.from).lte('data->>date', range.to)),
    ]);
    return reviewSummary(kind, range, habits, checks, todos, grades);
  }
  if (kind === 'exams') return examReminder(await records(sub.user_id, 'exams', (q) => q.eq('data->>date', tomorrow)));
  return todoReminder(await records(sub.user_id, 'todos', (q) => q.eq('data->>scope', 'day').lte('data->>period', today)), today);
}

async function runSchedule() {
  const { data: subs, error } = await supa.from('push_subscriptions').select('*');
  if (error) throw error;
  const sent: string[] = [];
  for (const sub of subs as Sub[]) {
    const { date, tomorrow, minutes } = localParts(new Date(), sub.tz || 'Europe/Zurich');
    const times: Record<Kind, string | null> = { habits: sub.habit_time, exams: sub.exam_time, todos: sub.todo_time, weekly: sub.review_time, monthly: sub.review_time };
    const last = { ...(sub.last_sent ?? {}) };
    let changed = false;
    for (const kind of Object.keys(times) as Kind[]) {
      if (!isDue(times[kind], minutes) || last[kind] === date) continue;
      try {
        const payload = await build(kind, sub, date, tomorrow);
        if (payload) sent.push(`${kind}:${await send(sub, payload)}`);
        last[kind] = date; // also when nothing was due, so we check only once a day
        changed = true;
      } catch (e) {
        console.error(kind, sub.endpoint.slice(0, 40), e);
      }
    }
    if (changed) await supa.from('push_subscriptions').update({ last_sent: last }).eq('endpoint', sub.endpoint);
  }
  return { subscriptions: subs.length, sent };
}

async function sendTest(userId: string) {
  const { data: subs } = await supa.from('push_subscriptions').select('*').eq('user_id', userId);
  const results = [];
  for (const sub of (subs ?? []) as Sub[]) {
    results.push(await send(sub, { title: '✅ LifeOS', body: 'Erinnerungen funktionieren!', url: './#/settings', tag: 'test' }));
  }
  return { devices: results.length, results };
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const secret = Deno.env.get('CRON_SECRET');
    if (secret && req.headers.get('x-cron-secret') === secret) return json(await runSchedule());

    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (token) {
      const { data } = await supa.auth.getUser(token);
      if (data.user) return json(await sendTest(data.user.id));
    }
    return json({ error: 'unauthorized' }, 401);
  } catch (e) {
    console.error(e);
    return json({ error: (e as { message?: string })?.message ?? JSON.stringify(e) }, 500);
  }
});
