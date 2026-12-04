import {mowingService} from './mowingServiceCatalog.js';
/** One intake contract for the booking UI, job ledger and public availability. */
export function intakeKind(requestedQuote: boolean, packageId: string, requiresQuote: boolean) {
  return requestedQuote || mowingService(packageId).quoteOnly || requiresQuote ? 'quote' : 'booking';
}

export function isUnscheduledQuote(job: { status?: string; scheduledDate?: number; source?: string; billingType?: string; quoteStatus?: string }) {
  return job.source === 'website_quote_request' && !job.scheduledDate ||
    job.status === 'quoted' ||
    // Older website requests were incorrectly stored as scheduled before approval.
    (job.status === 'scheduled' && job.source === 'website_booking' &&
      job.billingType === 'quote-required' && job.quoteStatus !== 'approved');
}

export function countsForAvailability(job: Parameters<typeof isUnscheduledQuote>[0]) {
  return Boolean(job.scheduledDate && job.status !== 'cancelled' && !isUnscheduledQuote(job));
}

export function intakeFields(kind: 'quote' | 'booking', date?: string, timeSlot: 'morning' | 'afternoon' = 'morning') {
  if (kind === 'quote') return {
    status: 'quoted', quoteStatus: 'draft', scheduledDate: 0, timeSlot,
    source: 'website_quote_request', billingType: 'quote-required', paymentStatus: 'unpaid'
  } as const;
  if (!date || !/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error('Choose an available date.');
  // Preserve the current calendar date encoding.
  const scheduledDate = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(scheduledDate)) throw new Error('Choose a valid service date.');
  return {status: 'scheduled', scheduledDate, timeSlot, source: 'website_booking', billingType: 'standard', paymentStatus: 'pending'} as const;
}

/** Accept a local Australian mobile or +61 version, with normal display separators. */
export function validBookingMobile(value: string) {
  const input = value.trim();
  if (!/^[+\d\s().-]+$/.test(input)) return false;
  return /^(?:0|\+61)[45]\d{8}$/.test(input.replace(/[\s().-]/g, ''));
}

export type IntakeReceipt = { id: string; kind: 'quote' | 'booking' };
export function receiptResult(input: {
  jobId: string | null;
  invoiceId: string | null;
  acknowledged?: IntakeReceipt;
  record?: { status?: string; scheduledDate?: number; source?: string; billingType?: string; quoteStatus?: string; paymentStatus?: string } | null;
}) {
  const {jobId, invoiceId, acknowledged, record} = input;
  if (jobId) {
    if (record) {
      if (record.status === 'cancelled') return 'unknown';
      if (isUnscheduledQuote(record)) return 'quote';
      if (countsForAvailability(record)) return 'booking';
      return 'unknown';
    }
    if (acknowledged?.id === jobId) return acknowledged.kind;
  } else if (invoiceId && record) {
    return 'invoice';
  }
  return 'unknown';
}
