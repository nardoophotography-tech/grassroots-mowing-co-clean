import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';

export function BookQuoteForm({quoteId, getToken, onBooked}: {
  quoteId: string;
  getToken: () => Promise<string>;
  onBooked: () => void;
}) {
  const [open,setOpen]=useState(false);
  const [state,setState]=useState<'idle'|'saving'|'saved'>('idle');
  const [error,setError]=useState('');
  const [suggestion,setSuggestion]=useState<{date:string;timeSlot:'morning'|'afternoon'}>();
  const form=useRef<HTMLFormElement>(null);
  const uncheckAgreement=()=>{
    const agreed=form.current?.elements.namedItem('agreed') as HTMLInputElement|null|undefined;
    if (agreed) agreed.checked=false;
  };
  if (state==='saved') return <div role="status" className="rounded-lg bg-green-50 p-4 space-y-3">
    <p className="font-semibold">Quote booked. No message was sent and no payment was taken.</p>
    <Button type="button" variant="outline" onClick={onBooked}>Back to jobs</Button>
  </div>;
  if (!open) return <Button type="button" className="w-full min-h-12 text-base" onClick={()=>setOpen(true)}>Book this quote</Button>;
  return <form ref={form} className="space-y-4 rounded-lg border border-ochre/25 p-4" onSubmit={async e=>{
    e.preventDefault();
    if (state==='saving') return;
    const fields = new FormData(e.currentTarget);
    const agreed=String(fields.get('price')??'');
    if (!/^\d+(\.\d{1,2})?$/.test(agreed)) { setError('Enter the agreed price in dollars and cents.'); return; }
    setError('');
    setSuggestion(undefined);
    setState('saving');
    try {
      const token=await getToken();
      const response=await fetch('/api/admin/book-quote',{method:'POST',headers:{
        Authorization:'Bearer '+token,'Content-Type':'application/json'
      },body:JSON.stringify({
        quoteId,address:fields.get('address'),date:fields.get('date'),timeSlot:fields.get('timeSlot'),
        agreedPriceCents:Math.round(Number(agreed)*100),customerAgreed:fields.get('agreed')==='on'
      })});
      const result=await response.json();
      if (!response.ok) {
        setError(result.error || 'The booking was not saved.');
        if (result.code==='SLOT_TAKEN') { uncheckAgreement(); setSuggestion(result.nextSlot); }
        setState('idle');
        return;
      }
      if (result.jobId!==quoteId) throw new Error('Unverified booking');
      setState('saved');
    } catch {
      setState('idle');
      setError('We couldn’t verify the booking. Reopen this quote or retry with the same details.');
    }
  }}>
    <fieldset className="space-y-4" disabled={state==='saving'}>
      <div><Label htmlFor="quote-address">Service address</Label><Input id="quote-address" name="address" required minLength={3} maxLength={240} /></div>
      <div><Label htmlFor="quote-price">Agreed price (AUD)</Label><Input id="quote-price" name="price" onChange={uncheckAgreement} type="number" inputMode="decimal" step="0.01" min="0.01" max="100000" required /></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="min-w-0"><Label htmlFor="quote-date">Service date</Label><Input id="quote-date" name="date" onChange={uncheckAgreement} type="date" className="min-w-0 w-full" required /></div>
        <div><Label htmlFor="quote-slot">Time</Label><select id="quote-slot" name="timeSlot" onChange={uncheckAgreement} required defaultValue="" className="block min-h-10 w-full rounded-md border border-charcoal/20 bg-white px-3 text-sm"><option value="" disabled>Choose a time</option><option value="morning">Morning</option><option value="afternoon">Afternoon</option></select></div>
      </div>
      <label className="flex min-h-10 items-start gap-2 text-sm"><input className="mt-0.5 shrink-0" name="agreed" type="checkbox" required/>The customer agreed to this price and time.</label>
      <p className="text-sm text-charcoal/75">This adds the job to your schedule. It won’t send a message or take payment.</p>
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
      {suggestion && <div className="space-y-2 rounded-lg bg-ochre/10 p-3">
        <p className="font-semibold">Next available: {new Date(suggestion.date+'T12:00:00+10:00').toLocaleDateString('en-AU',{timeZone:'Australia/Brisbane',weekday:'short',day:'numeric',month:'short'})}, {suggestion.timeSlot}</p>
        <Button type="button" variant="outline" onClick={()=>{
          const fields=form.current?.elements;
          if (!fields) return;
          (fields.namedItem('date') as HTMLInputElement).value=suggestion.date;
          (fields.namedItem('timeSlot') as HTMLSelectElement).value=suggestion.timeSlot;
          const agreed=fields.namedItem('agreed') as HTMLInputElement;
          agreed.checked=false;
          setError('');setSuggestion(undefined);
          agreed.focus();
        }}>Use this time</Button>
      </div>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="min-h-11">{state==='saving'?'Booking…':'Confirm booking'}</Button>
        <Button type="button" variant="outline" onClick={()=>{setOpen(false);setError('');setSuggestion(undefined);}}>Cancel</Button>
      </div>
    </fieldset>
  </form>;
}
