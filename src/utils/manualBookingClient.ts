export type ManualBookingSlot={date:string;timeSlot:'morning'|'afternoon'};

export class ManualBookingConflict extends Error {
  constructor(message:string,public nextSlot?:ManualBookingSlot) { super(message); }
}

export interface ManualBookingAttempt {
  key:string;
  requestId:string;
  uncertain:boolean;
}

export async function submitManualBooking(
  token:string,
  body:{date:string;timeSlot:string;job:object;oneOffClient?:object},
  ref:{current:ManualBookingAttempt|null}
):Promise<string> {
  const key=JSON.stringify(body);
  if (ref.current?.key!==key) {
    if (ref.current?.uncertain) throw new Error('The last booking may have saved. Retry with the original details or check Jobs before making a changed booking.');
    ref.current={key,requestId:crypto.randomUUID(),uncertain:false};
  }
  const attempt=ref.current;
  attempt.uncertain=true;
  try {
    const response=await fetch('/api/admin/manual-bookings',{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:JSON.stringify({...body,requestId:attempt.requestId}),
    });
    const result=await response.json().catch(()=>({}));
    if (response.ok && typeof result.jobId==='string') {
      if (ref.current===attempt) ref.current=null;
      return result.jobId;
    }
    if ([400,401,403,409].includes(response.status) && result.code!=='REQUEST_CHANGED') attempt.uncertain=false;
    const message=typeof result.error==='string'?result.error:'We couldn’t verify the booking. Retry with the same details or check Jobs.';
    if (result.code==='SLOT_TAKEN') {
      const next=result.nextSlot;
      const valid=typeof next?.date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(next.date) &&
        Number.isFinite(Date.parse(next.date)) && (next.timeSlot==='morning' || next.timeSlot==='afternoon');
      throw new ManualBookingConflict(message,valid ? next : undefined);
    }
    throw new Error(message);
  } catch(error) {
    if (error instanceof TypeError) throw new Error('We couldn’t verify the booking. Retry with the same details or check Jobs.');
    throw error;
  }
}
