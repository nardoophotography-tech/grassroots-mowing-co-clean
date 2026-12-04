import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { isUnscheduledQuote } from '../utils/bookingIntake';
import { brisbaneDate, ensureRun, loadRun, PublicBookingError, serviceDayBounds } from './publicBooking';

const slot = z.enum(['morning', 'afternoon']);
const request = z.object({
  requestId: z.string().uuid(),
  jobId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeSlot: slot,
  serviceSuburb: z.string().trim().min(2).max(100).regex(/^[\p{L}\p{N}][\p{L}\p{N} .’'-]*$/u).optional(),
  expectedScheduledDate: z.number().int().positive().max(8.64e15),
  expectedTimeSlot: slot,
  expectedUpdatedAt: z.number().int().nonnegative().max(8.64e15).nullable(),
}).strict();

export async function rescheduleJob(db: Firestore, input: unknown, actorId: string, nowMs = Date.now()) {
  const parsed = request.safeParse(input);
  if (!parsed.success) throw new PublicBookingError('INVALID_REQUEST', 'Check the job, service date and run.');
  const r = parsed.data;
  serviceDayBounds(r.date);
  const fingerprint = createHash('sha256').update(JSON.stringify(r)).digest('hex');
  const key = createHash('sha256').update(JSON.stringify([actorId, r.requestId])).digest('hex');
  const receipt = db.collection('jobRescheduleReceipts').doc(key);
  const job = db.collection('jobs').doc(r.jobId);
  const stale = () => new PublicBookingError('REQUEST_CHANGED', 'The job changed. Reopen it before trying again.');

  return db.runTransaction(async tx => {
    const [prior, requested] = await Promise.all([tx.get(receipt), tx.get(job)]);
    const original = requested.data();
    if (prior.exists) {
      if (prior.get('fingerprint') !== fingerprint ||
          original?.status !== 'scheduled' ||
          original.scheduledDate !== prior.get('scheduledDate') ||
          original.timeSlot !== r.timeSlot ||
          (original.updatedAt ?? null) !== prior.get('updatedAt')) throw stale();
      return { jobId: job.id, replayed: true, changed: prior.get('changed') === true };
    }
    if (original?.status !== 'scheduled' || !original.scheduledDate || isUnscheduledQuote(original)) {
      throw new PublicBookingError('JOB_UNAVAILABLE', 'Only a scheduled job can be moved.');
    }
    if (original.scheduledDate !== r.expectedScheduledDate || original.timeSlot !== r.expectedTimeSlot ||
        (original.updatedAt ?? null) !== r.expectedUpdatedAt) throw stale();

    const fromDay = brisbaneDate(original.scheduledDate);
    if (fromDay === r.date && original.timeSlot === r.timeSlot) {
      // Do not rewrite existing jobs or capacity records for an unchanged selection.
      return { jobId: job.id, replayed: false, changed: false };
    }
    const storedSuburb = typeof original.suburb === 'string' ? original.suburb.trim() : '';
    if (storedSuburb && r.serviceSuburb) {
      throw new PublicBookingError('INVALID_REQUEST', 'This job already has a service suburb. Reopen it before moving it.');
    }
    const suburb = storedSuburb || r.serviceSuburb;
    if (!suburb) throw new PublicBookingError('INVALID_REQUEST', 'Enter the service suburb for this older job.');
    const sourceLock = fromDay === r.date ? null : db.collection('publicBookingDays').doc(fromDay);
    const [run] = await Promise.all([loadRun(tx, db, r.date), ...(sourceLock ? [tx.get(sourceLock)] : [])]);
    const canonicalSuburb = run.settings.suburbSchedules.find(s => s.suburb.toLowerCase() === suburb.toLowerCase())?.suburb ?? suburb;
    await ensureRun(tx, db, { ...run, dayJobs: run.dayJobs.filter(row => row.id !== job.id) },
      r.date, canonicalSuburb, r.timeSlot, nowMs);
    const scheduledDate = Date.parse(r.date + 'T00:00:00Z');
    const updatedAt = Math.max(nowMs, (r.expectedUpdatedAt ?? 0) + 1);
    tx.set(run.lock, { updatedAt: nowMs }, { merge: true });
    if (sourceLock) tx.set(sourceLock, { updatedAt: nowMs }, { merge: true });
    tx.update(job, {
      scheduledDate,
      preferredDate: r.date,
      timeSlot: r.timeSlot,
      runType: r.timeSlot === 'morning' ? 'Morning Run' : 'Afternoon Run',
      ...(!storedSuburb ? { suburb: canonicalSuburb } : {}),
      updatedAt,
    });
    tx.create(receipt, { fingerprint, scheduledDate, updatedAt, changed: true });
    return { jobId: job.id, replayed: false, changed: true };
  });
}
