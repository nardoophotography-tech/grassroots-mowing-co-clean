import { useEffect,useRef } from 'react';
import type { ManualBookingConflict } from '@/utils/manualBookingClient';
import { Button } from '@/components/ui/Button';

export function ManualBookingSlotSuggestion({conflict,onChoose}:{conflict:ManualBookingConflict;onChoose:()=>void}) {
  const notice=useRef<HTMLDivElement>(null);
  useEffect(()=>{notice.current?.scrollIntoView({block:'center'});},[conflict]);
  const next=conflict.nextSlot;
  const day=next && new Intl.DateTimeFormat('en-AU',{dateStyle:'full',timeZone:'Australia/Brisbane'}).format(new Date(next.date+'T00:00:00+10:00'));
  return (
    <div ref={notice} role="alert" className="mt-3 rounded-lg border border-ochre/40 bg-ochre/10 p-3 text-sm text-charcoal">
      <p className="font-semibold">{conflict.message}</p>
      {next && (<>
        <p className="mt-1">Next available: {day}, {next.timeSlot}.</p>
        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={onChoose}>Use this time</Button>
      </>)}
    </div>
  );
}
