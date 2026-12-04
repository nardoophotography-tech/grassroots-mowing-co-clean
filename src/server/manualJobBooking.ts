import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { ensureRun, loadRun, PublicBookingError, serviceDayBounds } from './publicBooking.js';

const amount=z.number().finite().min(-100000).max(100000);
const charge=amount.min(0);
const short=z.string().trim().max(200);
const long=z.string().trim().max(5000);
const id=z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const addOn=z.object({id:short,name:short,price:amount,selected:z.boolean().optional()});
const location=z.object({
  latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),
  address:short,placeId:short.optional(),accuracy:z.number().finite().nonnegative(),
  source:z.enum(['gps','places','pin']),verified:z.literal(true),
});
const snapshot=z.object({
  basePrice:amount,packageId:short,packageName:short,gradeAdjustment:amount,conditionSurcharge:amount,
  urgencySurcharge:amount,addOnTotal:amount,addOns:z.array(addOn).max(50),
  tierAdjustment:amount,tierName:short,discount:amount,subtotal:amount,gst:amount,gstRate:amount.optional(),
  total:charge,squareFootage:z.number().finite().nonnegative().nullable().optional(),
  pricingVersionId:short.optional(),isQuoteRequired:z.boolean().optional(),
});
const schema=z.object({
  requestId:z.string().uuid(),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),timeSlot:z.enum(['morning','afternoon']),
  job:z.object({
    clientId:id.optional(),clientType:z.enum(['one_off','returning','premium','asset_management']),
    servicePackage:short,serviceGrade:z.enum(['standard','medium','heavy','extreme']),
    conditionFactors:z.object({
      timeSinceLastMow:z.enum(['under-2-weeks','2-4-weeks','1-2-months','over-2-months']),
      grassHeight:z.enum(['short','medium','tall','very-tall']),thickness:z.enum(['light','medium','thick','very-thick']),
      obstacles:z.enum(['low','medium','high']),urgency:z.enum(['normal','priority','urgent']),
    }),addOns:z.array(addOn).max(50),
    basePrice:amount,gradeAdjustment:amount,conditionSurcharge:amount,addOnTotal:amount,urgencySurcharge:amount,
    price:charge,pricingSnapshot:snapshot.optional(),manualOverride:z.boolean(),packageNotes:long.optional(),
    calculatedBasePrice:charge.optional(),priceAdjusted:z.boolean().optional(),priceAdjustedReason:long.optional(),
    billingType:z.enum(['included','extra','quote-required','standard']),
    recurringSchedule:z.enum(['weekly','fortnightly','monthly','one-off']),
    description:long,notes:long,
    photos:z.array(z.string().trim().max(2048).url().refine(x=>x.startsWith('https://'))).max(25).optional(),
  }).strict(),
  oneOffClient:z.object({
    name:z.string().trim().min(1).max(100),phone:z.string().trim().max(32),
    email:z.union([z.literal(''),z.string().trim().email().max(254)]),
    address:z.string().trim().min(3).max(200),suburb:z.string().trim().min(2).max(100),location:location.optional(),
  }).strict().optional(),
}).strict().superRefine((r,ctx)=>{
  if (Boolean(r.job.clientId)===Boolean(r.oneOffClient))
    ctx.addIssue({code:'custom',message:'Choose an existing client or enter a casual client.'});
  if (r.job.billingType==='quote-required' || (r.job.pricingSnapshot?.isQuoteRequired && !r.job.manualOverride))
    ctx.addIssue({code:'custom',message:'An unapproved quote cannot reserve a time. Agree a price before booking.'});
  if ((r.job.price<=0 && r.job.billingType!=='included') || (r.job.pricingSnapshot && Math.round(r.job.pricingSnapshot.total*100)!==Math.round(r.job.price*100)))
    ctx.addIssue({code:'custom',message:'Check the agreed job price before booking.'});
  if (r.job.priceAdjusted && !r.job.priceAdjustedReason)
    ctx.addIssue({code:'custom',message:'Give a reason for the manual price adjustment.'});
});

export async function reserveManualJob(db:Firestore,input:unknown,actorId:string,nowMs=Date.now()) {
  const parsed=schema.safeParse(input);
  if (!parsed.success) throw new PublicBookingError('INVALID_REQUEST',parsed.error.issues[0]?.message||'Check the details before booking.');
  const r=parsed.data;
  serviceDayBounds(r.date);
  const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
  const receipt=db.collection('manualBookingRequests').doc(digest(JSON.stringify([actorId,r.requestId])));
  const fingerprint=digest(JSON.stringify(r));
  const job=db.collection('jobs').doc();
  const client=r.job.clientId ? db.collection('clients').doc(r.job.clientId) : db.collection('clients').doc();
  return db.runTransaction(async tx=>{
    const previous=await tx.get(receipt);
    if (previous.exists) {
      if (previous.get('fingerprint')!==fingerprint) throw new PublicBookingError('REQUEST_CHANGED','This request was already booked. Check the original before trying again.');
      return {jobId:previous.get('jobId') as string,replayed:true};
    }
    const clientRecord=r.oneOffClient ?? (await tx.get(client)).data();
    const address=clientRecord?.location?.address || clientRecord?.address;
    if (!clientRecord || !clientRecord.name || !address || !clientRecord.suburb)
      throw new PublicBookingError('INVALID_REQUEST','The client needs a name, service address and suburb before booking.');
    const run=await loadRun(tx,db,r.date);
    const area=run.settings.suburbSchedules.find(s=>s.suburb.toLowerCase()===String(clientRecord.suburb).toLowerCase())?.suburb??clientRecord.suburb;
    await ensureRun(tx,db,run,r.date,area,r.timeSlot,nowMs);
    tx.set(run.lock,{updatedAt:nowMs},{merge:true});
    tx.create(receipt,{jobId:job.id,fingerprint,createdAt:nowMs,bookedBy:actorId});
    if (r.oneOffClient) tx.create(client,{
      ...r.oneOffClient,address,suburb:area,clientType:r.job.clientType,
      accountStatus:'up-to-date',createdAt:nowMs,notes:'Client created during job entry.',
    });
    tx.create(job,{
      ...r.job,clientId:client.id,clientName:clientRecord.name,clientPhone:clientRecord.phone||'',
      clientEmail:clientRecord.email||'',address,suburb:area,bookedPrice:r.job.price,
      ...(clientRecord.location?{location:clientRecord.location}:{}),
      status:'scheduled',scheduledDate:Date.parse(r.date+'T00:00:00Z'),preferredDate:r.date,timeSlot:r.timeSlot,
      runType:r.timeSlot==='morning'?'Morning Run':'Afternoon Run',
      source:'staff_booking',paymentStatus:'unpaid',createdAt:nowMs,updatedAt:nowMs,
    });
    return {jobId:job.id,replayed:false};
  });
}
