import { useId, useRef, useState, type FormEvent } from 'react';
import type { Job, TimeSlot } from '@/types';
import { Button } from '@/components/ui/Button';
import { toast } from 'react-hot-toast';

function serviceDate(ms: number) {
  const parts = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Brisbane', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(ms);
  return ['year', 'month', 'day'].map(part => parts.find(p => p.type === part)?.value).join('-');
}

function suggestedDate(date: string) {
  return new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Brisbane', weekday: 'short', month: 'short', day: 'numeric',
  }).format(new Date(date + 'T00:00:00Z'));
}

export function RescheduleJobForm({ job, getToken, onClose }: {
  job: Job; getToken: () => Promise<string>; onClose: () => void;
}) {
  const formId = useId();
  // Capture the schedule the operator saw when opening the form, not a later subscription update.
  const [original] = useState(() => ({
    jobId: job.id,
    expectedScheduledDate: job.scheduledDate,
    expectedTimeSlot: job.timeSlot,
    expectedUpdatedAt: job.updatedAt ?? null,
  }));
  const [date, setDate] = useState(() => serviceDate(job.scheduledDate));
  const [slot, setSlot] = useState(job.timeSlot);
  const [needsSuburb] = useState(() => typeof job.suburb !== 'string' || !job.suburb.trim());
  const [serviceSuburb, setServiceSuburb] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [suggestion, setSuggestion] = useState<{ date: string; timeSlot: TimeSlot }>();
  const sending = useRef(false);
  const last = useRef<{ key: string; requestId: string } | null>(null);
  const unchanged = date === serviceDate(original.expectedScheduledDate) && slot === original.expectedTimeSlot;

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending.current || stale || unchanged || !date || (needsSuburb && serviceSuburb.trim().length < 2)) return;
    sending.current = true;
    setBusy(true);
    setError('');
    setSuggestion(undefined);
    try {
      const key = JSON.stringify([date, slot, needsSuburb ? serviceSuburb.trim() : null]);
      if (last.current?.key !== key) last.current = { key, requestId: crypto.randomUUID() };
      const res = await fetch('/api/admin/reschedule-job', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await getToken() },
        body: JSON.stringify({ ...original, date, timeSlot: slot, requestId: last.current.requestId,
          ...(needsSuburb ? { serviceSuburb: serviceSuburb.trim() } : {}) }),
      });
      const body = await res.json();
      if (res.ok && body?.jobId === original.jobId && typeof body.changed === 'boolean') {
        toast.success(body.changed ? 'Visit moved. No message was sent.' : 'Visit time was unchanged.');
        onClose();
      } else if (!res.ok) {
        if (body?.code === 'REQUEST_CHANGED' || body?.code === 'JOB_UNAVAILABLE') setStale(true);
        const next = body?.nextSlot;
        if (next && /^\d{4}-\d{2}-\d{2}$/.test(next.date) && ['morning', 'afternoon'].includes(next.timeSlot)) {
          setSuggestion(next);
        }
        setError(typeof body?.error === 'string' ? body.error : 'Could not confirm the move. Retry the same details or reopen the job.');
      } else {
        setError('Could not confirm the move. Retry the same details or reopen the job.');
      }
    } catch {
      setError('Could not confirm the move. Retry the same details or reopen the job.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-3 border border-ochre/20 rounded-xl p-3">
      <p className="text-sm font-bold text-deep-red">Move this visit</p>
      <p className="text-xs text-charcoal">Only this visit changes. No customer message is sent.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label htmlFor={formId + '-date'} className="text-xs font-bold">Service date
          <input id={formId + '-date'} type="date" value={date} min={serviceDate(Date.now())} required
            disabled={busy || stale} onChange={e => { setDate(e.target.value); setError(''); setSuggestion(undefined); }}
            className="mt-1 block w-full min-h-11 rounded-lg border-ochre/30 border bg-background px-2 text-sm" />
        </label>
        <label htmlFor={formId + '-run'} className="text-xs font-bold">Run
          <select id={formId + '-run'} value={slot} disabled={busy || stale}
            onChange={e => { setSlot(e.target.value as TimeSlot); setError(''); setSuggestion(undefined); }}
            className="mt-1 block w-full min-h-11 rounded-lg border-ochre/30 border bg-background px-2 text-sm">
            <option value="morning">Morning</option>
            <option value="afternoon">Afternoon</option>
          </select>
        </label>
      </div>
      {needsSuburb && (
        <label htmlFor={formId + '-suburb'} className="block text-xs font-bold">Service suburb
          <input id={formId + '-suburb'} type="text" value={serviceSuburb} minLength={2} maxLength={100} required
            autoComplete="address-level2" disabled={busy || stale}
            onChange={e => { setServiceSuburb(e.target.value); setError(''); setSuggestion(undefined); }}
            className="mt-1 block w-full min-h-11 rounded-lg border-ochre/30 border bg-background px-2 text-sm" />
        </label>
      )}
      {error && <p role="alert" className="text-sm text-deep-red">{error}</p>}
      {suggestion && !stale && (
        <Button type="button" variant="outline" disabled={busy} onClick={() => {
          setDate(suggestion.date); setSlot(suggestion.timeSlot); setSuggestion(undefined); setError('');
        }}>
          Try {suggestedDate(suggestion.date)}, {suggestion.timeSlot}
        </Button>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || stale || unchanged || !date || (needsSuburb && serviceSuburb.trim().length < 2)} className="min-h-11">
          {busy ? 'Saving…' : 'Save new time'}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onClose} className="min-h-11">Close</Button>
      </div>
    </form>
  );
}
