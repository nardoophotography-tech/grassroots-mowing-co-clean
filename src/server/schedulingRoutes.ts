import express, { type Express } from 'express';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { bookWebsiteQuote, PublicBookingError } from './publicBooking.js';
import { reserveManualJob } from './manualJobBooking.js';
import { rescheduleJob } from './rescheduleJob.js';

const OWNER_EMAILS=['nardoophotography@gmail.com','jacka4687@gmail.com'] as const;

export function registerSchedulingRoutes(
  app: Pick<Express,'post'>, db: Firestore, auth: Pick<Auth,'verifyIdToken'>,
  ownerEmails: readonly string[]=OWNER_EMAILS,
) {
  const handler=(run: typeof bookWebsiteQuote, allowStaff=false)=>async (req:express.Request,res:express.Response)=>{
    const bearer=req.get('Authorization');
    if (!bearer?.startsWith('Bearer ')) return res.status(401).json({code:'SIGN_IN',error:'Sign in again before scheduling.'});
    let actor;
    try { actor=await auth.verifyIdToken(bearer.slice(7),true); }
    catch { return res.status(401).json({code:'SIGN_IN',error:'Sign in again before scheduling.'}); }
    // A profile's displayed role isn't a signed permission to schedule.
    const verifiedOwner=actor.email_verified===true && ownerEmails.includes(actor.email?.toLowerCase()??'');
    if (!verifiedOwner && actor.admin!==true && !(allowStaff && actor.staff===true)) {
      return res.status(403).json({code:'FORBIDDEN',error:allowStaff?'This account is not authorised to schedule jobs.':'Only an authorised owner can book a quote.'});
    }
    try {
      const result=await run(db,req.body,actor.uid);
      return res.status(result.replayed?200:201).json(result);
    } catch (err) {
      if (err instanceof PublicBookingError) {
        return res.status(err.code==='NOT_READY'?503:err.code==='INVALID_REQUEST'?400:409)
          .json({code:err.code,error:err.message,nextSlot:err.nextSlot});
      }
      console.error('[Workforce scheduling] Save was not verified.');
      return res.status(503).json({code:'RETRY',error:'We couldn’t verify the change. Reopen the job or retry with the same details.'});
    }
  };
  app.post('/api/admin/book-quote',express.json({limit:'8kb'}),handler(bookWebsiteQuote));
  app.post('/api/admin/manual-bookings',express.json({limit:'64kb'}),handler(reserveManualJob,true));
  app.post('/api/admin/reschedule-job',express.json({limit:'8kb'}),handler(rescheduleJob,true));
}
