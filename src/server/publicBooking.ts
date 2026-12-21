import { calculatePublicLawnPrice } from '../services/publicLawnPricing.js';
import { LAWN_SIZE_IDS, GRASS_IDS, ACCESS_IDS, FREQUENCY_IDS, LAWN_SIZE_OPTIONS, resolvePublicLawnScope } from '../services/publicLawnScope.js';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore';
import type { BookingSettings, BusinessSettings, Job } from '../types';
import type { CalendarBlock } from '../data/blockoutLogic';
import { DEFAULT_BOOKING_SETTINGS } from '../utils/bookingSettings';
import { computeDayAvailability } from '../utils/scheduling';
import { intakeKind, validBookingMobile } from '../utils/bookingIntake';
import { calculateServicePrice } from '../services/pricingEngine';

const requestSchema = z.object({
  requestId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeSlot: z.enum(['morning', 'afternoon']),
  suburb: z.string().trim().min(2).max(100),
  address: z.string().trim().min(3).max(240),
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(32).refine(v => !v || validBookingMobile(v)),
  email: z.union([z.literal(''), z.string().trim().email().max(254)]),
  clientType: z.enum(['one_off', 'returning', 'premium', 'asset_management']),
  servicePackage: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
  serviceGrade: z.enum(['standard', 'medium', 'heavy', 'extreme']),
  squareFootage: z.number().finite().nonnegative().max(10_000_000).default(0),
  lawnScope: z.object({
    size:z.enum(LAWN_SIZE_IDS), grass:z.enum(GRASS_IDS), access:z.enum(ACCESS_IDS),
    frequency:z.enum(FREQUENCY_IDS), extras:z.boolean(),
  }).strict(),
  conditionFactors: z.object({
    timeSinceLastMow: z.enum(['under-2-weeks', '2-4-weeks', '1-2-months', 'over-2-months']),
    grassHeight: z.enum(['short', 'medium', 'tall', 'very-tall']),
    thickness: z.enum(['light', 'medium', 'thick', 'very-thick']),
    obstacles: z.enum(['low', 'medium', 'high']),
    urgency: z.enum(['normal', 'priority', 'urgent']),
  }),
  addOnIds: z.array(z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/)).max(20),
  expectedPriceCents: z.number().int().positive().max(10_000_000),
}).strict().refine(r => Boolean(r.phone || r.email));
export type PublicBookingRequest = z.infer<typeof requestSchema>;

export class PublicBookingError extends Error {
  constructor(public code: 'INVALID_REQUEST'|'SLOT_TAKEN'|'PRICE_CHANGED'|'NOT_READY'|'REQUEST_CHANGED'|'QUOTE_UNAVAILABLE'|'JOB_UNAVAILABLE', message: string, public nextSlot?: {date:string;timeSlot:'morning'|'afternoon'}) { super(message); }
}

export function brisbaneDate(nowMs: number) {
  const parts = new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Brisbane',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(nowMs);
  return ['year','month','day'].map(k => parts.find(p=>p.type===k)?.value).join('-');
}

export function serviceDayBounds(date: string) {
  const utc = Date.parse(date+'T00:00:00Z');
  if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0,10)!==date) throw new PublicBookingError('INVALID_REQUEST','Choose a valid date.');
  // Queensland is UTC+10 throughout the year.
  const lower = utc - 10*60*60*1000;
  return [lower,lower+86400000] as const;
}

export async function loadRun(tx: Transaction, db: Firestore, date: string) {
  const [lower,upper]=serviceDayBounds(date);
  const lock=db.collection('publicBookingDays').doc(date);
  const [,bizDoc,policyDoc,jobs,blocks]=await Promise.all([
    tx.get(lock),
    tx.get(db.collection('settings').doc('business')),
    tx.get(db.collection('bookingSettings').doc('main')),
    tx.get(db.collection('jobs').where('scheduledDate','>=',lower).where('scheduledDate','<',upper)),
    tx.get(db.collection('calendar_blocks').where('status','==','active')),
  ]);
  const settings=bizDoc.data() as BusinessSettings|undefined;
  if (!settings?.pricing || !Array.isArray(settings.suburbSchedules)) throw new PublicBookingError('NOT_READY','Booking settings are unavailable. Please try again.');
  const stored=policyDoc.data() as Partial<BookingSettings>|undefined;
  const policy={...DEFAULT_BOOKING_SETTINGS,...stored,workingDays:{...DEFAULT_BOOKING_SETTINGS.workingDays,...stored?.workingDays},timeSlots:stored?.timeSlots?.length?stored.timeSlots:DEFAULT_BOOKING_SETTINGS.timeSlots};
  const localNoon=new Date(date+'T12:00:00');
  const dayJobs=jobs.docs.map(d=>({...d.data(),id:d.id,scheduledDate:localNoon.getTime()} as Job));
  const liveBlocks=blocks.docs.map(d=>({id:d.id,...d.data()} as CalendarBlock));
  return {lock,settings,policy,localNoon,dayJobs,liveBlocks};
}

export async function ensureRun(tx: Transaction, db: Firestore, run: Awaited<ReturnType<typeof loadRun>>, date: string, suburb: string, slot: 'morning'|'afternoon', nowMs: number) {
  // Private block reasons stay private, but their times are still unavailable.
  const blocks=run.liveBlocks.map(b=>({...b,showPublic:true}));
  const available=(day:Date,jobs:Job[])=>computeDayAvailability(day,{suburb,jobs,settings:run.settings,blocks,bookingSettings:run.policy});
  const dayAvailability=available(run.localNoon,run.dayJobs);
  const isFuture=(d:string,s:'morning'|'afternoon')=>{
    const time=run.policy.timeSlots.find(t=>t.id===s)?.time || (s==='morning'?'08:00':'13:00');
    return Date.parse(d+'T'+time.slice(0,5)+':00+10:00')>nowMs;
  };
  if (dayAvailability[slot] && isFuture(date,slot)) return;
  function taken(nextSlot?:{date:string;timeSlot:'morning'|'afternoon'}):never {
    throw new PublicBookingError('SLOT_TAKEN','That time is no longer available. Choose another time.',nextSlot);
  }
  if (slot==='morning' && dayAvailability.afternoon && isFuture(date,'afternoon')) taken({date,timeSlot:'afternoon'});
  const start=Math.max(Date.parse(date+'T00:00:00Z')+86400000,Date.parse(brisbaneDate(nowMs)+'T00:00:00Z'));
  const first=(new Date(start)).toISOString().slice(0,10);
  const end=(new Date(start+14*86400000)).toISOString().slice(0,10);
  const [lower]=serviceDayBounds(first),[upper]=serviceDayBounds(end);
  const jobs=await tx.get(db.collection('jobs').where('scheduledDate','>=',lower).where('scheduledDate','<',upper));
  const byDay=new Map<string,Job[]>();
  for (const doc of jobs.docs) {
    const row=doc.data() as Job;
    const day=brisbaneDate(row.scheduledDate);
    const noon=new Date(day+'T12:00:00').getTime();
    byDay.set(day,[...(byDay.get(day)??[]),{...row,scheduledDate:noon}]);
  }
  for (let ms=start;ms<start+14*86400000;ms+=86400000) {
    const day=new Date(ms).toISOString().slice(0,10);
    const a=available(new Date(day+'T12:00:00'),byDay.get(day)??[]);
    for (const timeSlot of ['morning','afternoon'] as const) {
      if (a[timeSlot] && isFuture(day,timeSlot)) taken({date:day,timeSlot});
    }
  }
  taken();
}

const quoteApprovalSchema=z.object({
  quoteId:z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeSlot:z.enum(['morning','afternoon']),
  agreedPriceCents:z.number().int().positive().max(10_000_000),
  address:z.string().trim().min(3).max(240),
  customerAgreed:z.literal(true),
}).strict();

export async function bookWebsiteQuote(db: Firestore, input: unknown, ownerId: string, nowMs = Date.now()) {
  const parsed=quoteApprovalSchema.safeParse(input);
  if (!parsed.success) throw new PublicBookingError('INVALID_REQUEST','Check the agreed price, address, date and time.');
  const r=parsed.data;
  serviceDayBounds(r.date);
  const job=db.collection('jobs').doc(r.quoteId);
  const receipt=db.collection('quoteBookingReceipts').doc(r.quoteId);
  const fingerprint=createHash('sha256').update(JSON.stringify(r)).digest('hex');
  return db.runTransaction(async tx=>{
    const [prior,requested]=await Promise.all([tx.get(receipt),tx.get(job)]);
    const quote=requested.data();
    if (prior.exists) {
      if (prior.get('fingerprint')!==fingerprint || quote?.status!=='scheduled') throw new PublicBookingError('REQUEST_CHANGED','This quote was already booked. Reopen the job to review it.');
      return {jobId:job.id,replayed:true};
    }
    if (quote?.source!=='website_quote_request' || quote.status!=='quoted' || quote.scheduledDate!==0 ||
        !['draft','sent','approved'].includes(quote.quoteStatus) || !quote.suburb ||
        quote.paymentStatus==='paid' || quote.paymentStatus==='successful' || quote.invoiceId) {
      throw new PublicBookingError('QUOTE_UNAVAILABLE','This quote is no longer available to book. Reopen it to check.');
    }
    const run=await loadRun(tx,db,r.date);
    const suburb=run.settings.suburbSchedules.find(x=>x.suburb.toLowerCase()===String(quote.suburb).toLowerCase())?.suburb??quote.suburb;
    await ensureRun(tx,db,run,r.date,suburb,r.timeSlot,nowMs);
    const total=r.agreedPriceCents/100;
    tx.set(run.lock,{updatedAt:nowMs},{merge:true});
    tx.create(receipt,{fingerprint,createdAt:nowMs,approvedBy:ownerId});
    tx.update(job,{
      status:'scheduled',quoteStatus:'approved',quoteApprovedAt:nowMs,
      scheduledDate:Date.parse(r.date+'T00:00:00Z'),preferredDate:r.date,timeSlot:r.timeSlot,
      runType:r.timeSlot==='morning'?'Morning Run':'Afternoon Run',
      suburb,address:r.address,location:FieldValue.delete(),
      price:total,bookedPrice:total,basePrice:total,manualOverride:true,
      gradeAdjustment:0,conditionSurcharge:0,addOnTotal:0,urgencySurcharge:0,
      pricingSnapshot:null,pricingStatus:'calculated',billingType:'standard',paymentStatus:'unpaid',updatedAt:nowMs,
    });
    return {jobId:job.id,replayed:false};
  });
}

export async function reservePublicBooking(db: Firestore, input: unknown, userId?: string, nowMs = Date.now()) {
  const parsed=requestSchema.safeParse(input);
  if (!parsed.success) throw new PublicBookingError('INVALID_REQUEST','Check your contact, service and booking details.');
  const r=parsed.data;
  const scopePlan=resolvePublicLawnScope(r.lawnScope);
  if (scopePlan.kind!=='booking' || r.servicePackage!==scopePlan.servicePackage ||
      r.serviceGrade!=='standard' || r.addOnIds.length!==0 || r.squareFootage!==0) {
    throw new PublicBookingError('INVALID_REQUEST','This lawn needs a custom quote or a fresh price review.');
  }
  serviceDayBounds(r.date);
  const today=brisbaneDate(nowMs);
  const requestKey=createHash('sha256').update(r.requestId).digest('hex');
  const fingerprint=createHash('sha256').update(JSON.stringify({...r,addOnIds:[...new Set(r.addOnIds)].sort(),userId:userId??null})).digest('hex');
  const receipt=db.collection('publicBookingRequests').doc(requestKey);
  const job=db.collection('jobs').doc();

  return db.runTransaction(async tx=>{
    // Every public booking for this Brisbane day reads and writes the same
    // record. This serializes checks of the entire day, including different runs
    // and suburbs. The receipt and job are committed or rolled back together.
    const prior=await tx.get(receipt);
    if (prior.exists) {
      if (prior.get('fingerprint')!==fingerprint) throw new PublicBookingError('REQUEST_CHANGED','This booking was already submitted. Check the original before trying again.');
      const originalId=prior.get('jobId') as string;
      const original=await tx.get(db.collection('jobs').doc(originalId));
      return {jobId:originalId,replayed:true,payOnArrival:original.get('paymentStatus')==='pending-cash'};
    }
    const run=await loadRun(tx,db,r.date);
    const {settings,policy,lock}=run;
    if (today<policy.bookingIntakeOpenDate) throw new PublicBookingError('NOT_READY','Online bookings are not open yet.');
    const suburb=settings.suburbSchedules.find(s=>s.suburb.toLowerCase()===r.suburb.toLowerCase())?.suburb??r.suburb;
    const pkg=settings.pricing.packageDetails?.[r.servicePackage];
    if (!pkg || pkg.active===false || !(pkg.publicEnabled??pkg.active??true)) throw new PublicBookingError('INVALID_REQUEST','This service isn’t available to book online.');
    const addonIds=[...new Set(r.addOnIds)];
    const addOns=addonIds.map(id=>{
      const info=settings.pricing.addOnDetails?.[id];
      const price=settings.pricing.addOns?.[id];
      if (typeof price!=='number'||!Number.isFinite(price)||info?.active===false) throw new PublicBookingError('INVALID_REQUEST','A selected extra is not available.');
      return {id,name:info?.name||id,price,selected:true};
    });
    // Tier pricing is not trusted solely because a guest typed a URL parameter.
    const clientType=userId?r.clientType:'one_off';
    const payOnArrival=clientType==='one_off';
    const snapshot=calculatePublicLawnPrice(settings.pricing,r.servicePackage,clientType,r.serviceGrade,r.conditionFactors,addOns,'standard',0,scopePlan.minutes);
    if (intakeKind(false,r.servicePackage,snapshot.isQuoteRequired)==='quote') throw new PublicBookingError('INVALID_REQUEST','This service needs a quote, not a booking.');
    if (Math.round(snapshot.total*100)!==r.expectedPriceCents) throw new PublicBookingError('PRICE_CHANGED','The price has changed. Refresh the booking page and review the new price before booking.');
    await ensureRun(tx,db,run,r.date,suburb,r.timeSlot,nowMs);

    tx.set(lock,{updatedAt:nowMs},{merge:true});
    tx.create(receipt,{jobId:job.id,fingerprint,createdAt:nowMs});
    tx.create(job,{
      clientId:userId??'anonymous_guest_'+job.id,clientName:r.name,customerName:r.name,name:r.name,
      clientPhone:r.phone,phone:r.phone,clientEmail:r.email,email:r.email,
      address:r.address,location:{address:r.address,latitude:0,longitude:0,accuracy:0,source:'pin',verified:true},suburb,
      status:'scheduled',scheduledDate:Date.parse(r.date+'T00:00:00Z'),preferredDate:r.date,timeSlot:r.timeSlot,
      runType:r.timeSlot==='morning'?'Morning Run':'Afternoon Run',clientType,
      servicePackage:r.servicePackage,serviceType:r.servicePackage,service:r.servicePackage,jobType:r.servicePackage,
      serviceGrade:r.serviceGrade,squareFootage:0,estimatedDurationMinutes:scopePlan.minutes,
      yardSize:LAWN_SIZE_OPTIONS.find(option=>option.id===r.lawnScope.size)?.label??'Not confirmed',lawnScope:r.lawnScope,
      conditionFactors:r.conditionFactors,addOns,billingType:'standard',
      basePrice:snapshot.basePrice,gradeAdjustment:snapshot.gradeAdjustment,conditionSurcharge:snapshot.conditionSurcharge,
      addOnTotal:snapshot.addOnTotal,urgencySurcharge:snapshot.urgencySurcharge,price:snapshot.total,
      pricingSnapshot:{...snapshot,squareFootage:r.squareFootage,addOns},recurringSchedule:'one-off',
      description:'Website Booking: '+snapshot.packageName,notes:'',
      ...(payOnArrival ? {paymentMethod:'cash',paymentStatus:'pending-cash'} : {paymentStatus:'pending'}),
      source:'website_booking',
      createdAt:nowMs,updatedAt:nowMs,
    });
    return {jobId:job.id,replayed:false,payOnArrival};
  });
}
