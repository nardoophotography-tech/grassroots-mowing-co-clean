import type { Firestore } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';
import { rescheduleJob } from '../src/server/rescheduleJob';

type Data = Record<string, any>;
type Query = { collection: string; predicates: ((d: Data) => boolean)[] };
type Doc = { id: string; path: string };
const date = (d: string) => Date.parse(d + 'T00:00:00Z');
const originalDay = '2026-12-07';
const targetDay = '2026-12-08';
const now = date('2026-12-04');
const job = (day: string, timeSlot = 'morning', overrides: Data = {}) => ({
  scheduledDate: date(day), timeSlot, updatedAt: 123, suburb: 'Mount Isa', status: 'scheduled',
  price: 91.25, bookedPrice: 91.25, paymentStatus: 'paid', invoiceId: 'test-invoice',
  clientName: 'Synthetic', order: 2, notes: 'Keep this note', workerId: 'test-worker',
  recurringSchedule: 'fortnightly', ...overrides,
});

function store(extra: Data = {}) {
  let ledger: Data = {
    'settings/business': { pricing: {}, suburbSchedules: [{ suburb: 'Mount Isa' }], },
    'bookingSettings/main': {
      maxBookingsPerDay: 2,
      timeSlots: [
        { id: 'morning', label: 'Morning', time: '08:00', enabled: true, maxBookings: 1 },
        { id: 'afternoon', label: 'Afternoon', time: '13:00', enabled: true, maxBookings: 1 },
      ],
    },
    'jobs/job-a': job(originalDay),
    ...extra,
  };
  let revision = 0;
  const snapshot = (r: Doc, state: Data) => ({
    id: r.id, exists: r.path in state, data: () => state[r.path], get: (k: string) => state[r.path]?.[k],
  });
  const query = (collection: string, predicates: Query['predicates'] = []) => ({
    collection, predicates,
    where: (key: string, op: string, value: unknown) => query(collection, [...predicates, row =>
      op === '==' ? row[key] === value : op === '>=' ? row[key] >= (value as number) : row[key] < (value as number)]),
    doc: (id: string) => ({ id, path: collection + '/' + id }),
  });
  const db = {
    collection: query,
    async runTransaction<R>(work: (t: any) => Promise<R>) {
      for (let retry = 0; retry < 5; retry++) {
        const startedAt = revision;
        const state = { ...ledger };
        const writes: Array<(next: Data) => void> = [];
        const merge = (r: Doc, data: Data) => (next: Data) => { next[r.path] = { ...next[r.path], ...data }; };
        const result = await work({
          get: async (r: Doc | Query) => {
            if (writes.length) throw new Error('All reads must precede writes');
            if ('path' in r) return snapshot(r, state);
            return { docs: Object.entries(state).flatMap(([path, data]) =>
              path.startsWith(r.collection + '/') && r.predicates.every(p => p(data))
                ? [snapshot({path, id: path.split('/').at(-1)!}, state)] : []) };
          },
          set: (r: Doc, value: Data) => writes.push(merge(r, value)),
          update: (r: Doc, value: Data) => writes.push(merge(r, value)),
          create: (r: Doc, value: Data) => writes.push(next => {
            if (r.path in next) throw new Error('Duplicate document');
            next[r.path] = value;
          }),
        });
        if (startedAt !== revision) continue;
        if (writes.length) {
          const next = { ...ledger };
          writes.forEach(write => write(next));
          ledger = next; revision++;
        }
        return result;
      }
      throw new Error('Conflict retry exhausted');
    },
  } as unknown as Firestore;
  return { db, get state() { return ledger; } };
}

const input = (overrides: Data = {}) => ({
  requestId: 'cc920a8a-77e9-4fdc-9d29-e60f6cb11e00', jobId: 'job-a', date: targetDay,
  timeSlot: 'morning', expectedScheduledDate: date(originalDay), expectedTimeSlot: 'morning',
  expectedUpdatedAt: 123, ...overrides,
});

describe('staff rescheduling in a simulated Firestore transaction', () => {
  it('moves one booking atomically, without changing price, payment, customer, or recurrence', async () => {
    const s = store();
    const old = s.state['jobs/job-a'];
    await expect(rescheduleJob(s.db, input(), 'staff', now)).resolves.toMatchObject({ changed: true, replayed: false });
    expect(s.state['jobs/job-a']).toEqual({ ...old, scheduledDate: date(targetDay), preferredDate: targetDay, runType: 'Morning Run', updatedAt: now });
    expect(s.state['publicBookingDays/' + originalDay]).toBeDefined();
    expect(s.state['publicBookingDays/' + targetDay]).toBeDefined();
    await expect(rescheduleJob(s.db, input(), 'staff', now + 1)).resolves.toMatchObject({ replayed: true });
    await expect(rescheduleJob(s.db, input({ timeSlot: 'afternoon' }), 'staff', now + 1)).rejects.toMatchObject({ code: 'REQUEST_CHANGED' });
  });

  it('excludes the existing visit from its own day capacity when switching runs', async () => {
    const s = store({ 'bookingSettings/main': { maxBookingsPerDay: 1 } });
    await expect(rescheduleJob(s.db, input({ date: originalDay, timeSlot: 'afternoon' }), 'staff', now))
      .resolves.toMatchObject({ changed: true });
    expect(s.state['jobs/job-a'].runType).toBe('Afternoon Run');
  });

  it('leaves the original intact for a full or privately blocked destination', async () => {
    for (const extra of [
      { 'jobs/job-other': job(targetDay) },
      { 'calendar_blocks/synthetic': { status: 'active', date: targetDay, slot: 'morning', repeat: 'none', showPublic: false } },
    ]) {
      const s = store(extra);
      const before = s.state;
      await expect(rescheduleJob(s.db, input(), 'staff', now)).rejects.toMatchObject({
        code: 'SLOT_TAKEN', nextSlot: { date: targetDay, timeSlot: 'afternoon' },
      });
      expect(s.state).toBe(before);
    }
  });

  it('rejects stale, invalid and no-longer-scheduled jobs before mutation', async () => {
    const s = store();
    await expect(rescheduleJob(s.db, input({ expectedUpdatedAt: 42 }), 'staff', now)).rejects.toMatchObject({ code: 'REQUEST_CHANGED' });
    await expect(rescheduleJob(s.db, input({ date: '2026-12-35' }), 'staff', now)).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
    const done = store({ 'jobs/job-a': job(originalDay, 'morning', { status: 'completed' }) });
    await expect(rescheduleJob(done.db, input(), 'staff', now)).rejects.toMatchObject({ code: 'JOB_UNAVAILABLE' });
  });

  it('does not write anything for an unchanged selection', async () => {
    const s = store();
    const old = s.state;
    await expect(rescheduleJob(s.db, input({ date: originalDay }), 'staff', now)).resolves.toMatchObject({ changed: false });
    expect(s.state).toBe(old);
  });

  it('fills a missing legacy suburb during a move but does not let a caller change an existing suburb', async () => {
    const s = store({ 'jobs/job-a': job(originalDay, 'morning', { suburb: ' ' }) });
    await expect(rescheduleJob(s.db, input(), 'staff', now)).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
    await expect(rescheduleJob(s.db, input({ serviceSuburb: '<bad>' }), 'staff', now)).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
    await expect(rescheduleJob(s.db, input({ serviceSuburb: 'mount isa' }), 'staff', now)).resolves.toMatchObject({ changed: true });
    expect(s.state['jobs/job-a'].suburb).toBe('Mount Isa');
    const current = store();
    await expect(rescheduleJob(current.db, input({ serviceSuburb: 'Other suburb' }), 'staff', now)).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
    expect(current.state['jobs/job-a'].suburb).toBe('Mount Isa');
  });

  it('allows only one of two concurrent moves into the last place under simulated retries', async () => {
    const s = store({ 'jobs/job-b': job(originalDay, 'afternoon') });
    const settled = await Promise.allSettled([
      rescheduleJob(s.db, input(), 'staff', now),
      rescheduleJob(s.db, input({ jobId: 'job-b', expectedTimeSlot: 'afternoon', requestId: '9df0942d-f2a2-4a87-95b2-61d735f2f741' }), 'owner', now),
    ]);
    expect(settled.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    const failed = settled.find(r => r.status === 'rejected') as PromiseRejectedResult;
    expect(failed.reason.code).toBe('SLOT_TAKEN');
    expect(['jobs/job-a', 'jobs/job-b'].map(key => s.state[key].scheduledDate).sort()).toEqual([date(originalDay), date(targetDay)]);
  });
});
