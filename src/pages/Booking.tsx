import { standardPackageForBlock } from '@/utils/propertyPricing';
import { WholeBlockMap } from '@/components/WholeBlockMap';
import { PUBLIC_MOWING_EXTRAS, mowingExtra, mowingQuoteNotes } from '@/utils/mowingExtras';
import { calculatePublicLawnPrice, mountIsaStandardRate } from '@/services/publicLawnPricing';
import { mowingService } from '@/utils/mowingServiceCatalog';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useSearchParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useJobs, useClients, useSettings, useBookingSettings } from '@/hooks/useFirebase';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { Badge } from '@/components/ui/Badge';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { SUBURBS, ADD_ON_LABELS, CLIENT_TYPE_LABELS } from '@/constants';
import { format, addDays, getDay } from 'date-fns';
import { motion } from 'motion/react';
import { CheckCircle2, ChevronRight, MapPin, Calendar, Users, ArrowLeft, Zap, Sparkles, Building2, ClipboardList } from 'lucide-react';
import { AboriginalFlagBadge } from '@/components/AboriginalFlagBadge';
import { cn } from '@/lib/utils';
import { Mythos } from '@/lib/mythos';
import { ClientCalendar } from '@/components/Calendar/ClientCalendar';
import { useBlockouts } from '@/data/blockoutStore';
import { ImagePlaceholder } from '@/components/ImagePlaceholder';
import { calculateServicePrice } from '@/services/pricingEngine';
import { calculateBookingPrice } from '@/utils/pricing';
import { notificationService } from '@/services/notificationService';
import { GrassRootsGuardian } from '@/components/GrassRootsGuardian';
import { intakeFields, intakeKind, validBookingMobile } from '@/utils/bookingIntake';

const bookingSchema = z.object({
  name: z.string().trim().min(1, 'Enter your first name.'),
  email: z.union([z.string().email(), z.literal('')]).optional(),
  phone: z.string().trim().refine(v => !v || validBookingMobile(v), 'Enter a valid Australian mobile number.'),
  location: z.any().optional(),
  suburb: z.string().optional(),
  date: z.string().optional(),
  timeSlot: z.enum(['morning', 'afternoon']),
  runType: z.enum(['Morning Run', 'Afternoon Run', 'Flexible']),
  clientType: z.enum(['one_off', 'returning', 'premium', 'asset_management']),
  serviceType: z.string().min(1, 'Please select a service package'),
  serviceGrade: z.enum(['standard', 'medium', 'heavy', 'extreme']),
  agencyName: z.string().optional(),
  squareFootage: z.number().optional(),
  addOns: z.array(z.object({
    id: z.string(),
    name: z.string(),
    price: z.number(),
    selected: z.boolean(),
  })),
  conditionFactors: z.object({
    timeSinceLastMow: z.enum(['under-2-weeks', '2-4-weeks', '1-2-months', 'over-2-months']),
    grassHeight: z.enum(['short', 'medium', 'tall', 'very-tall']),
    thickness: z.enum(['light', 'medium', 'thick', 'very-thick']),
    obstacles: z.enum(['low', 'medium', 'high']),
    urgency: z.enum(['normal', 'priority', 'urgent']),
  }),
  notes: z.string().optional(),
}).refine(data => Boolean(data.phone?.trim() || data.email?.trim()), {message:'Add a mobile number or email so we can contact you.', path:['phone']});

type BookingFormValues = z.infer<typeof bookingSchema>;

export const Booking = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const candidate = useLocation().state?.property;
  const selectedPackage = searchParams.get('package');
  const property = candidate && typeof candidate.street === 'string' && candidate.street.trim().length > 2 &&
    typeof candidate.suburb === 'string' && candidate.suburb.trim().length > 1 && /^[A-Z0-9]{2,20}$/i.test(candidate.lotId) &&
    (selectedPackage === 'custom' || (typeof selectedPackage === 'string' && standardPackageForBlock(candidate.area) === selectedPackage))
    ? candidate as { street:string; suburb:string; lotId:string; area:number|null } : undefined;
  const contactlessRequest = searchParams.get('package') === 'custom' && searchParams.get('visit') === 'contactless';
  const { user, profile } = useAuth();
  const { jobs, addJob } = useJobs();
  const { addClient } = useClients();
  const { settings, loading: settingsLoading } = useSettings();
  const blocks = useBlockouts();
  const { bookingSettings } = useBookingSettings();

  // Intake gate: before bookingIntakeOpenDate, submit is blocked
  const todayStr = new Date().toISOString().slice(0, 10);
  const bookingsOpen = todayStr >= (bookingSettings?.bookingIntakeOpenDate ?? '2026-06-26');

  // Step 1 (client type selector) has been removed from the public flow.
  // All public bookings start at step 2 (customer details). clientType defaults
  // to 'one_off' unless the URL param provides an override (e.g. ?type=asset_management).
  const initialExtra = mowingExtra(searchParams.get('extra'));
  const [quoteExtras,setQuoteExtras] = React.useState<string[]>(initialExtra ? [initialExtra.id] : []);
  const [serviceDurationMinutes,setServiceDurationMinutes] = React.useState(60);
  const [step, setStep] = React.useState(initialExtra || contactlessRequest || property ? 2 : 1);
  const [requestedQuote, setRequestedQuote] = React.useState(Boolean(initialExtra) ||
    mowingService(searchParams.get('package') || '').quoteOnly);
  const submitLock = React.useRef(false);
  const bookingAttempt = React.useRef<{ key: string; id: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [slotMessage, setSlotMessage] = React.useState('');
  const [slotSuggestion,setSlotSuggestion] = React.useState<{date:string;timeSlot:'morning'|'afternoon'}>();
  const savedJob = React.useRef(false);

  const [publicJobs, setPublicJobs] = React.useState<any[]>([]);

  const refreshPublicJobs = React.useCallback(async () => {
    try {
      const response=await fetch('/api/public/job-counts', {cache:'no-store'});
      if (!response.ok) return;
      const data=await response.json();
      if (Array.isArray(data)) setPublicJobs(data);
    } catch { /* the authoritative submit check still applies */ }
  }, []);
  React.useEffect(() => { void refreshPublicJobs(); }, [refreshPublicJobs]);
  const effectiveJobs = publicJobs;

  const { register, handleSubmit, watch, setValue, setError, clearErrors, trigger, formState: { errors } } = useForm<BookingFormValues>({
    resolver: zodResolver(bookingSchema) as any,
    defaultValues: {
      name: profile?.displayName || '',
      email: profile?.email || '',
      phone: '',
      suburb: property?.suburb,
      timeSlot: 'morning',
      runType: 'Morning Run',
      clientType: (searchParams.get('type') as any) || 'one_off',
      serviceType: (initialExtra ? 'custom' : (searchParams.get('package') as any)) || 'standard_yard',
      serviceGrade: 'standard',
      squareFootage: 0,
      addOns: Object.entries(settings?.pricing?.addOns || {}).map(([id, price]) => {
        const detail = settings?.pricing?.addOnDetails?.[id];
        if (detail && !detail.active) return null;
        return {
          id,
          name: detail?.name || ADD_ON_LABELS[id] || id,
          price: (settings?.pricing?.addOns as any)?.[id] || 0,
          selected: false
        };
      }).filter((a): a is any => a !== null),
      conditionFactors: {
        timeSinceLastMow: 'under-2-weeks',
        grassHeight: 'short',
        thickness: 'light',
        obstacles: 'low',
        urgency: 'normal',
      }
    }
  });

  const watchedValues = watch();

  const [manualAddress, setManualAddress] = React.useState(property?.street || '');
  
  React.useEffect(() => {
    if (watchedValues.location?.address && !manualAddress) {
      setManualAddress(watchedValues.location.address);
    }
  }, [watchedValues.location?.address]); 

  const locationConfirmed = !!watchedValues.location?.verified;

  if (settingsLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-secondary border-t-transparent" />
      </div>
    );
  }

  const calculateEstimate = () => {
    const rules = settings?.pricing || { base: {}, addOns: {} };
    return calculatePublicLawnPrice(
      rules,
      watchedValues.serviceType || 'standard_yard',
      watchedValues.clientType,
      watchedValues.serviceGrade,
      watchedValues.conditionFactors,
      (watchedValues.addOns || []).filter(a => a.selected),
      requestedQuote ? 'quote-required' : 'standard',
      watchedValues.squareFootage,
      serviceDurationMinutes
    );
  };

  const onSubmit = async (data: BookingFormValues) => {
    const snapshot = calculateEstimate();

    const kind = intakeKind(requestedQuote, data.serviceType, snapshot.isQuoteRequired);
    if (submitLock.current || savedJob.current || step !== 5) return;
    if (kind === 'quote' && !data.notes?.trim()) {
      setError('notes', {message:'Tell us briefly what work you need.'}, {shouldFocus:true});
      return;
    }
    if (kind === 'booking') {
      if (!data.location?.verified) {
        setStep(2);
        return;
      }
      if (!bookingsOpen || !data.date || snapshot.total <= 0 || !settings) {
        toast.error('Choose an available service date and package.');
        return;
      }

    }
    submitLock.current = true;
    setIsSubmitting(true);
    try {
      const currentUserId = user?.uid || profile?.uid || ('anonymous_guest_' + Date.now());
      const intake = intakeFields(kind, data.date, data.timeSlot);
      const jobData: any = {
        clientId: currentUserId,
        customerName: data.name,
        clientName: data.name,
        name: data.name,
        clientPhone: data.phone,
        phone: data.phone,
        clientEmail: data.email,
        email: data.email,
        address: kind === 'booking' ? data.location?.address || '' : '',
        location: kind === 'booking' ? data.location || null : null,
        suburb: data.suburb || '',
        ...intake,
        ...(kind === 'booking' ? { preferredDate: data.date, runType: data.runType } : {}),
        clientType: data.clientType,
        servicePackage: (data.serviceType || 'standard_yard') as any,
        serviceType: data.serviceType,
        service: data.serviceType,
        estimatedDurationMinutes: kind === 'booking' ? serviceDurationMinutes : undefined,
        jobType: data.serviceType,
        serviceGrade: data.serviceGrade,
        yardSize: data.squareFootage ? `${data.squareFootage} sqft` : "Town block",
        conditionFactors: data.conditionFactors,
        addOns: data.addOns.filter(a => a.selected).map(a => ({ id: a.id, name: a.name, price: a.price, selected: true })),
        basePrice: snapshot.basePrice,
        gradeAdjustment: snapshot.gradeAdjustment,
        conditionSurcharge: snapshot.conditionSurcharge,
        addOnTotal: snapshot.addOnTotal,
        urgencySurcharge: snapshot.urgencySurcharge,
        price: kind === 'quote' ? 0 : snapshot.total,
        squareFootage: data.squareFootage,
        pricingSnapshot: {
          ...snapshot,
          squareFootage: data.squareFootage,
          addOns: snapshot.addOns.map(a => ({ id: a.id, name: a.name, price: a.price, selected: true }))
        },
        recurringSchedule: 'one-off' as any,
        description: `${kind === 'quote' ? 'Website Quote Request' : 'Website Booking'}: ${snapshot.packageName}`,
        notes: kind === 'quote' ? mowingQuoteNotes(quoteExtras, [contactlessRequest ? 'Contactless visit requested.' : '', property ? 'Selected property: ' + property.street + ', ' + property.suburb + ' (lot ' + property.lotId + ').' : '', data.notes || ''].filter(Boolean).join('\n')) : (data.notes || ''),
        createdAt: Date.now(),
        updatedAt: Date.now()
      };

      let jobId: string;
      let replayed=false;
      let payOnArrival=false;
      if (kind === 'quote') {
        jobId = await addJob(jobData, {notify:false});
      } else {
        const request = {
          date:data.date,timeSlot:data.timeSlot,suburb:data.suburb?.trim()||'',
          address:data.location.address,name:data.name,phone:data.phone,email:data.email||'',
          clientType:data.clientType,servicePackage:data.serviceType,serviceGrade:data.serviceGrade,
          squareFootage:data.squareFootage||0,estimatedDurationMinutes:serviceDurationMinutes,conditionFactors:data.conditionFactors,
          addOnIds:data.addOns.filter(a=>a.selected).map(a=>a.id),
          expectedPriceCents:Math.round(snapshot.total*100),
        };
        const key=JSON.stringify(request);
        if (bookingAttempt.current?.key !== key) bookingAttempt.current={key,id:crypto.randomUUID()};
        const token=user && !user.isAnonymous ? await user.getIdToken() : '';
        const response=await fetch('/api/public/bookings',{
          method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
          body:JSON.stringify({...request,requestId:bookingAttempt.current.id}),
        });
        const result=await response.json().catch(()=>({}));
        if (!response.ok || typeof result.jobId!=='string') {
          if (result.code==='SLOT_TAKEN') {
            void refreshPublicJobs();
            setValue('date',undefined);
            setSlotMessage('That time is no longer available. Choose another time.');
            setSlotSuggestion(result.nextSlot);
            setStep(4);
            return;
          }
          throw new Error(result.error || 'We couldn’t verify the booking. Try the same details again to check it.');
        }
        jobId=result.jobId;
        replayed=Boolean(result.replayed);
        payOnArrival=result.payOnArrival===true;
      }
      if (!jobId) throw new Error('Could not verify that your request was saved.');

      savedJob.current=true;

      try {
        await notificationService.notifyRole(
          'admin', 
          kind === 'quote' ? 'New Quote Request' : 'New Booking',
          `${data.name} in ${data.suburb}. Scope: ${snapshot.packageName}.`,
          `/jobs/${jobId}`,
          'success'
        );


      } catch (err) {
        console.warn("[Booking] Notification engine skipped safely:", err);
      }

      if (kind === 'quote') {
        navigate(`/booking-success?kind=quote&jobId=${encodeURIComponent(jobId)}`, {state:{receipt:{id:jobId,kind:'quote'}}});
        return;
      }
      if (!replayed) void notificationService.triggerNotification('booking-confirmed', {
        ...jobData, id: jobId, ...(payOnArrival ? {paymentMethod:'cash',paymentStatus:'pending-cash'} : {}),
      }).catch(err => console.warn('[Booking] Confirmation unavailable', err));
      navigate(`/booking-success?jobId=${encodeURIComponent(jobId)}`, {state:{receipt:{id:jobId,kind:'booking',payOnArrival}}});
    } catch (error: any) {
      console.error('Booking Process Error:', error);
      toast.error(error.message || 'The booking system encountered an operational hurdle.');
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  };

  const onInvalid = (formErrors: any) => {
    console.error('Form Validation Errors:', formErrors);
    const errorEntries = Object.entries(formErrors);
    if (errorEntries.length > 0) {
      const [field, error] = errorEntries[0];
      const message = (error as any).message || `Invalid ${field}`;
      toast.error(message);
    }
  };

  const nextStep = () => setStep(s => s + 1);
  const isQuote = intakeKind(requestedQuote, watchedValues.serviceType, calculateEstimate().isQuoteRequired) === 'quote';
  const choosePath = (quote: boolean) => {
    setRequestedQuote(quote);
    if (quote) setValue('serviceType', 'custom_quote');
    else if (watchedValues.serviceType === 'custom_quote') setValue('serviceType', 'standard_yard');
    setStep(2);
  };

  return (
    <div className="public-booking-layout min-h-screen bg-background pb-32 relative overflow-hidden">
      <div className="absolute inset-0 subtle-grid opacity-10 pointer-events-none" />
      
      <div className="fixed -top-10 -left-10 w-64 h-64 pointer-events-none select-none opacity-[0.02]">
        <GrassRootsGuardian size={250} />
      </div>

      <header className={cn('bg-charcoal text-white relative overflow-hidden', step === 1 ? 'pb-10 pt-5' : 'pb-7 pt-4')}>
        {step === 1 && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0"
            style={{ background: 'linear-gradient(90deg, rgba(12,10,9,.84) 0%, rgba(12,10,9,.73) 38%, rgba(12,10,9,.38) 66%, rgba(12,10,9,.17) 100%), linear-gradient(0deg, rgba(12,10,9,.50), transparent 45%)' }} />
        )}
        <div className="max-w-5xl mx-auto px-5 sm:px-8 relative">
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,43%)] items-center gap-x-1 sm:gap-x-5">
            <div className="min-w-0">
            <Button variant="ghost" size="sm"
              aria-label={step === 1 ? 'Back to GrassRoots home' : 'Back one step'}
              onClick={() => {
                if (step === 1) navigate('/');
                else if (step === 5) setStep(requestedQuote ? 2 : isQuote ? 3 : 4);
                else if (property && step === 2) navigate('/find-property');
                else if (property && step === 4) setStep(2);
                else setStep(step - 1);
              }}
              className="text-white hover:bg-white/10 h-11 w-11 rounded-full border border-white/25 p-0">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          <div className={step === 1 ? 'mt-5 sm:mt-7' : 'mt-3 sm:mt-4'}>
            <p className="text-amber-200 font-bold uppercase tracking-[.17em] text-[11px] mb-2">Mount Isa, Queensland</p>
            <h1 className={cn('font-serif text-white font-bold tracking-tight leading-tight max-w-2xl',step === 1 ? 'text-[2.25rem] sm:text-5xl' : 'text-2xl sm:text-3xl')}>
              {step === 1 ? 'Lawn mowing & yard care' : requestedQuote || (step === 5 && isQuote) ? 'Request a quote' : 'Book your lawn care'}
            </h1>
            {step === 1 && <div className="mt-3 flex items-center gap-2 text-sm text-white/90">
              <AboriginalFlagBadge height={14} />
              <span>Local, Aboriginal-led lawn and yard care</span>
            </div>}
          </div>
            </div>
            <img
              src="/logo-new-transparent.png"
              alt="GrassRoots Mowing Co."
              data-testid="booking-brand-logo"
              className="block w-full max-w-[164px] sm:max-w-[200px] lg:max-w-[228px] h-auto object-contain justify-self-end"
              width={1450}
              height={1085}
            />
          </div>
        </div>
      </header>

      <div className={cn('mx-auto px-4 sm:px-6 relative z-10',step === 1 ? 'max-w-5xl -mt-4' : 'max-w-xl mt-5')}>
        {step > 1 && step < 6 && (
          <nav aria-label="Booking progress" className="mb-4 text-sm font-semibold text-charcoal/80">
            {requestedQuote ? (step === 2 ? 'Step 1 of 2 · Your details' : 'Step 2 of 2 · Review your request') :
              (step === 2 ? 'Your details' : step === 3 ? 'Choose a service' : step === 4 ? 'Pick a time' : isQuote ? 'Review your request' : 'Review your booking')}
          </nav>
        )}
        <form noValidate onSubmit={handleSubmit(onSubmit as any, onInvalid)}>
          {step === 1 && (
            <section aria-label="Choose a service path" className="grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => choosePath(false)}
                className="group flex flex-col gap-3 rounded-2xl border border-primary/20 bg-white px-5 py-5 text-left shadow-sm hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:p-6">
                <Calendar className="h-6 w-6 text-primary" aria-hidden="true" />
                <span className="text-xl font-bold text-charcoal">Book a standard mow</span>
                <span className="text-sm leading-relaxed text-charcoal/80">For everyday lawn mowing. Choose an available time and see the price before you confirm.</span>
                <span className="mt-auto font-bold text-primary flex items-center gap-2">Start booking <ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
              </button>
              <button type="button" onClick={() => choosePath(true)}
                className="group flex flex-col gap-3 rounded-2xl border border-ochre/35 bg-white px-5 py-5 text-left shadow-sm hover:border-ochre focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:p-6">
                <ClipboardList className="h-6 w-6 text-primary" aria-hidden="true" />
                <span className="text-xl font-bold text-charcoal">Request a quote</span>
                <span className="text-sm leading-relaxed text-charcoal/80">For acreage, heavy clean-ups or custom work. Tell us what you need. No date or payment needed.</span>
                <span className="mt-auto font-bold text-primary flex items-center gap-2">Start quote request <ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
              </button>
              <p className="text-sm leading-relaxed sm:col-span-2">
                Won’t be home? <Link to="/booking?package=custom&amp;visit=contactless" reloadDocument className="font-semibold underline underline-offset-4">Request a contactless visit</Link>.
              </p>
            </section>
          )}

          {step === 2 && (
            <Card className="border-border shadow-premium rounded-[32px] overflow-hidden bg-surface/80 backdrop-blur-sm">
              <CardHeader className="bg-primary/5 py-4 border-b border-border">
                <CardTitle className="flex items-center gap-2 font-black text-charcoal uppercase tracking-tight italic text-sm">
                  <MapPin size={16} className="text-primary" />
                  Your Details
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 pt-4 px-4 pb-6">
                {requestedQuote && contactlessRequest && (
                  <p className="rounded-lg border border-ochre/30 bg-cream p-3 text-sm">
                    <strong>Contactless visit requested.</strong> You don’t need to be home. We’ll agree on access and payment before the visit.
                  </p>
                )}
                <p className="text-sm text-charcoal/80">Give us a mobile number or email. You don’t need both.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="intake-name" className="text-charcoal/90 font-bold text-sm tracking-normal sm:font-black sm:uppercase sm:text-[8px] sm:tracking-[0.2em] sm:italic">First name</Label>
                    <Input id="intake-name" autoComplete="given-name" aria-invalid={!!errors.name} aria-describedby={errors.name ? 'intake-name-error' : undefined} {...register('name')} className="w-full h-11 text-xs font-bold rounded-xl" placeholder="e.g. Alex" />
                  {errors.name?.message && <p id="intake-name-error" role="alert" className="text-sm text-deep-red">{errors.name.message}</p>}
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="intake-phone" className="text-charcoal/90 font-bold text-sm tracking-normal sm:font-black sm:uppercase sm:text-[8px] sm:tracking-[0.2em] sm:italic">Mobile</Label>
                    <Input id="intake-phone" type="tel" autoComplete="tel" aria-invalid={!!errors.phone} aria-describedby={errors.phone ? 'intake-phone-error' : undefined} {...register('phone')} className="w-full h-11 text-xs font-bold rounded-xl" placeholder="0400..." />
                  {errors.phone?.message && <p id="intake-phone-error" role="alert" className="text-sm text-deep-red">{errors.phone.message}</p>}
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="intake-email" className="text-charcoal/90 font-bold text-sm tracking-normal sm:font-black sm:uppercase sm:text-[8px] sm:tracking-[0.2em] sm:italic">Email</Label>
                  <Input id="intake-email" type="email" autoComplete="email" aria-invalid={!!errors.email} aria-describedby={errors.email ? 'intake-email-error' : undefined} {...register('email')} className="w-full h-11 text-xs font-bold rounded-xl" placeholder="email@region.co" />
                  {errors.email?.message && <p id="intake-email-error" role="alert" className="text-sm text-deep-red">{errors.email.message}</p>}
                </div>
                
                <div className="space-y-3 pt-2">
                  {!requestedQuote && <div className="space-y-1">
                    <Label htmlFor="intake-address" className="text-charcoal/90 font-bold text-sm tracking-normal sm:font-black sm:uppercase sm:text-[8px] sm:tracking-[0.2em] sm:italic">Property address</Label>
                    <Input id="intake-address" readOnly={!!property} autoComplete="street-address" value={manualAddress} onChange={(e) => setManualAddress(e.target.value)} className="w-full h-11 text-xs font-bold rounded-xl" placeholder="e.g. 12 Simpson Street" aria-invalid={!!errors.location} aria-describedby={errors.location ? 'intake-address-error' : undefined} />
                    {errors.location?.message && <p id="intake-address-error" role="alert" className="text-sm text-deep-red">{String(errors.location.message)}</p>}
                  </div>}

                  <div className="space-y-1">
                    <Label htmlFor="intake-suburb" className="text-charcoal/90 font-bold text-sm tracking-normal sm:font-black sm:uppercase sm:text-[8px] sm:tracking-[0.2em] sm:italic">Suburb</Label>
                    <Input id="intake-suburb" readOnly={!!property} aria-invalid={!!errors.suburb} aria-describedby={errors.suburb ? 'intake-suburb-error' : undefined} {...register('suburb')} className="w-full h-11 text-xs font-bold rounded-xl" placeholder="e.g. Mount Isa" />
                  {errors.suburb?.message && <p id="intake-suburb-error" role="alert" className="text-sm text-deep-red">{errors.suburb.message}</p>}
                  </div>


                </div>

                {property && <Link to="/find-property" className="text-sm font-semibold underline">Change property</Link>}
                {!requestedQuote && !property && <WholeBlockMap address={manualAddress} suburb={watchedValues.suburb || ''} />}

                <Button
                  type="button"
                  onClick={async () => {
                    clearErrors(['location', 'suburb']);
                    const addr = manualAddress.trim();
                    const sub = (watchedValues.suburb || '').trim();
                    const contactsOK = await trigger(['name','phone','email'], {shouldFocus:true});
                    if (!contactsOK) return;
                    if (!sub) {
                      setError('suburb', {message:'Enter the suburb.'}, {shouldFocus:true});
                      return;
                    }
                    if (!requestedQuote && !addr) {
                      setError('location', {message:'Enter the service address.'});
                      document.getElementById('intake-address')?.focus();
                      return;
                    }
                    setValue('location', requestedQuote ? undefined : {latitude:0,longitude:0,address:addr,accuracy:0,source:'pin',verified:true});
                    setValue('suburb', sub);
                    setStep(requestedQuote ? 5 : property ? 4 : 3);
                  }}
                  className="w-full bg-primary hover:bg-primary-hover text-white h-12 rounded-full font-black uppercase tracking-[0.2em] text-[10px]"
                >
                  Continue <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </CardContent>
            </Card>
          )}

          {step === 4 && (
            <Card className="border-border shadow-premium rounded-[32px] overflow-hidden bg-surface/80 backdrop-blur-sm">
              <CardHeader className="bg-primary/5 py-4 border-b border-border">
                <CardTitle className="flex items-center gap-2 font-black text-charcoal uppercase tracking-tight italic text-sm">
                  <Calendar size={16} className="text-primary" />
                  Schedule
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 pt-4 px-4 pb-6">
                {slotMessage && <p role="alert" className="rounded-xl bg-ochre/10 p-3 text-sm text-charcoal">{slotMessage}</p>}
                {slotSuggestion && <div className="rounded-xl border p-3 space-y-2">
                  <p className="text-sm font-semibold">Next available: {format(new Date(slotSuggestion.date+'T12:00:00'),'EEE d MMM')}, {slotSuggestion.timeSlot}</p>
                  <Button type="button" variant="outline" onClick={()=>{
                    setValue('date',slotSuggestion.date);
                    setValue('timeSlot',slotSuggestion.timeSlot);
                    setValue('runType',slotSuggestion.timeSlot==='morning'?'Morning Run':'Afternoon Run');
                    setSlotMessage('');setSlotSuggestion(undefined);
                    setStep(5);
                  }}>Review this time</Button>
                </div>}
                <ClientCalendar
                  suburb={watchedValues.suburb}
                  jobs={effectiveJobs}
                  settings={settings!}
                  selectedDate={watchedValues.date}
                  selectedSlot={watchedValues.timeSlot}
                  blocks={blocks}
                  bookingSettings={bookingSettings}
                  onSelect={(date, slot) => {
                    setSlotMessage('');setSlotSuggestion(undefined);
                    setValue('date', date);
                    setValue('timeSlot', slot);
                    // Keep runType in sync so jobs save under the correct run
                    setValue('runType', slot === 'morning' ? 'Morning Run' : 'Afternoon Run');
                  }}
                />
                <Button type="button" onClick={nextStep} disabled={!watchedValues.date} className="w-full bg-primary h-12 rounded-full font-black uppercase tracking-widest text-[10px] shadow-premium">
                  Review & Confirm <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </CardContent>
            </Card>
          )}

          {step === 3 && (
            <Card className="border-border shadow-premium rounded-[32px] overflow-hidden bg-surface/80 backdrop-blur-sm">
              <CardHeader className="bg-primary/5 py-4 border-b border-border">
                <CardTitle className="flex items-center gap-2 font-black text-charcoal uppercase tracking-tight italic text-sm">
                  <ClipboardList size={16} className="text-primary" />
                  Service
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 pt-4 px-4 pb-6">
                {settingsLoading ? (
                  <div className="p-4 text-center rounded-xl bg-gray-50 border border-gray-100">
                    <p className="text-sm font-bold text-gray-500">Loading services...</p>
                  </div>
                ) : !settings?.pricing ? (
                  <div className="p-4 text-center rounded-xl bg-red-50 border border-red-100">
                    <p className="text-sm font-bold text-red-600">Services could not be loaded.<br/>Please refresh or contact GrassRoots Mowing Co.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {Object.entries(settings.pricing.packageDetails || {})
                      .filter(([id, pkg]: [string, any]) => {
                        const isPublic = pkg.publicEnabled ?? pkg.active ?? pkg.enabled ?? true;
                        return isPublic && pkg.active !== false;
                      })
                      .sort((a: any, b: any) => (a[1].displayOrder || 0) - (b[1].displayOrder || 0))
                      .map(([id, detail]: [string, any]) => {
                        const fixedRate = mountIsaStandardRate(id);
                        const service = mowingService(id, detail.name, detail.publicDescription || detail.description);
                        const isCalculated = fixedRate !== undefined &&
                          intakeKind(requestedQuote, id, watchedValues.conditionFactors.obstacles==='high') === 'booking';
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setValue('serviceType', id as any)}
                            className={cn("flex flex-col p-3 rounded-2xl border-2 text-left h-32 relative transition-colors", watchedValues.serviceType === id ? "border-secondary bg-secondary/5 ring-1 ring-secondary" : "border-border bg-background hover:border-secondary/50")}
                          >
                            <span className="font-black text-[10px] uppercase tracking-tight italic">{service.name}</span>
                            <span className="text-xs sm:text-[9px] text-charcoal/80 sm:text-clay font-bold mt-1 line-clamp-2">{service.description}</span>
                            
                            <div className="mt-auto flex flex-col">
                              {isCalculated ? (
                                <span className="text-xs font-black text-primary">From $129 · 60-minute minimum</span>
                              ) : (
                                <span className="text-xs font-black text-primary">Quote required</span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                  </div>
                )}
                
                {!settingsLoading && settings?.pricing && Object.entries(settings.pricing.packageDetails || {}).filter(([id, pkg]: [string, any]) => (pkg.publicEnabled ?? pkg.active ?? pkg.enabled ?? true) && pkg.active !== false).length === 0 && (
                  <div className="p-4 text-center rounded-xl bg-gray-50 border border-gray-100">
                    <p className="text-sm font-bold text-gray-500">No booking packages are currently available.<br/>Please contact GrassRoots Mowing Co.</p>
                  </div>
                )}

                {!requestedQuote && (
                  <div className="mt-4 rounded-xl border border-primary/15 bg-white p-4 space-y-2">
                    <label htmlFor="service-duration" className="block text-sm font-bold text-charcoal">Estimated service time</label>
                    <select id="service-duration" value={serviceDurationMinutes} onChange={e=>setServiceDurationMinutes(Number(e.target.value))} className="w-full rounded-lg border border-charcoal/20 bg-white p-3 text-sm">
                      {[60,90,120,150,180,210,240].map(minutes => <option key={minutes} value={minutes}>{minutes + ' minutes · 
                {!requestedQuote && <label className="flex gap-2 items-center text-sm">
                  <input type="checkbox" checked={watchedValues.conditionFactors.obstacles==='high'}
                    onChange={e=>setValue('conditionFactors.obstacles',e.target.checked?'high':'low')} />
                  I need extra work, or the lawn is overgrown or hard to access
                </label>}

                <Button 
                  type="button" 
                  onClick={() => {
                    if (isQuote) setValue('date', undefined);
                    setStep(isQuote ? 5 : 4);
                  }}
                  disabled={!watchedValues.serviceType}
                  className="w-full bg-primary h-12 rounded-full font-black uppercase tracking-widest text-[10px] shadow-premium disabled:opacity-50"
                >
                  {isQuote ? 'Review Quote Request' : 'Choose a Time'} <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </CardContent>
            </Card>
          )}

          {step === 5 && (
            <Card className="border-border shadow-premium rounded-[32px] overflow-hidden bg-surface/80 backdrop-blur-sm">
              <CardHeader className="bg-primary/5 py-4 border-b border-border">
                <CardTitle className="flex items-center gap-2 font-black text-charcoal uppercase tracking-tight italic text-sm">
                  <CheckCircle2 size={16} className="text-primary" />
                  {isQuote ? 'Review Quote Request' : 'Price Summary'}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 pt-4 px-4 pb-6">
                {(() => {
                  const est = calculateEstimate();
                  return (
                    <div className="bg-background p-4 rounded-2xl border border-border space-y-3">
                      <div className="flex justify-between text-xs sm:text-[9px] font-bold text-charcoal/80 sm:text-clay sm:uppercase sm:italic border-b border-border/40 pb-2">
                        <span>Customer</span>
                        <span className="text-charcoal">{watchedValues.name}</span>
                      </div>
                      <div className="flex justify-between text-xs sm:text-[9px] font-bold text-charcoal/80 sm:text-clay sm:uppercase sm:italic">
                        <span>Service</span>
                        <div className="text-right flex flex-col items-end">
                          <span className="text-charcoal">{est.packageName}</span>
                          <span className="text-xs sm:text-[10px] text-charcoal/80 normal-case mt-1 max-w-[200px] leading-snug">
                            {mowingService(watchedValues.serviceType, est.packageName, settings?.pricing?.packageDetails?.[watchedValues.serviceType as keyof typeof settings.pricing.packageDetails]?.description).description}
                          </span>
                        </div>
                      </div>
                      <div className="flex justify-between text-xs sm:text-[9px] font-bold text-charcoal/80 sm:text-clay sm:uppercase sm:italic">
                        <span>{isQuote ? 'Booking' : 'Date'}</span>
                        <span className="text-charcoal">{isQuote ? 'No time reserved' : watchedValues.date ? new Date(watchedValues.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}</span>
                      </div>
                      <div className="border-t border-border/40 pt-2">
                        {isQuote ? (
                          <div className="flex justify-between items-center">
                            <span className="text-[10px] font-black text-primary uppercase tracking-[0.2em] italic">Custom Quote</span>
                            <span className="text-sm font-black text-clay italic">We'll be in touch</span>
                          </div>
                        ) : (
                          <>
                            <div className="flex justify-between text-[9px] text-clay mb-1">
                              <span>Service amount</span>
                              <span>${est.subtotal.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between text-[9px] text-clay mb-2">
                              <span>GST (not charged)</span>
                              <span>${est.gst.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] font-black text-primary uppercase tracking-[0.2em] italic">Total payable</span>
                              <span className="text-xl font-black text-primary">${est.total.toFixed(2)}</span>
                            </div>
                            {watchedValues.clientType === 'one_off' && <p className="text-sm font-semibold text-charcoal mt-2">Cash on arrival. Nothing is charged online.</p>}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })()}
                {isQuote && <div className="space-y-2">
                  <fieldset className="space-y-1 mb-4">
                    <legend className="text-sm font-bold mb-2">What would you like quoted? <span className="font-normal">(optional)</span></legend>
                    {PUBLIC_MOWING_EXTRAS.map(extra=>(
                      <label key={extra.id} className="flex items-center gap-2 text-sm min-h-8">
                        <input type="checkbox" checked={quoteExtras.includes(extra.id)}
                          onChange={event=>{const checked=event.target.checked;setQuoteExtras(ids=>checked?[...new Set([...ids,extra.id])]:ids.filter(id=>id!==extra.id));}} />
                        {extra.label}
                      </label>
                    ))}
                  </fieldset>
                  <Label htmlFor="quote-notes">What work do you need?</Label>
                  <Textarea id="quote-notes" {...register('notes')} aria-invalid={!!errors.notes} aria-describedby={errors.notes ? 'intake-notes-error' : undefined} placeholder={contactlessRequest ? "Tell us what needs mowing and how we can access it. Please leave out gate codes." : "Tell us the size, condition and access so we can price the work."} />
                  {errors.notes?.message && <p id="intake-notes-error" role="alert" className="text-sm text-deep-red">{errors.notes.message}</p>}
                </div>}
                {!isQuote && !bookingsOpen ? (
                  <div className="w-full rounded-2xl bg-ochre/10 border border-ochre/30 p-4 text-center">
                    <p className="text-[11px] font-black text-ochre uppercase tracking-[0.15em] italic">
                      Online bookings open {bookingSettings?.bookingIntakeOpenDate ?? '2026-06-26'}.
                    </p>
                    <p className="text-[10px] text-clay/70 mt-1">
                      You can view the form now, but bookings cannot be submitted yet.
                    </p>
                  </div>
                ) : (
                  <Button type="submit" className="w-full bg-secondary hover:bg-secondary-hover text-white h-14 rounded-full font-black uppercase tracking-[0.2em] text-[11px] shadow-premium italic" isLoading={isSubmitting}>
                    {(() => {
                      const est = calculateEstimate();
                      return isQuote ? "Send Quote Request" : "Confirm Booking";
                    })()} 
                    {(() => {
                      const est = calculateEstimate();
                      return !isQuote && <Zap size={16} className="ml-2" />;
                    })()}
                  </Button>
                )}
              </CardContent>
            </Card>
          )}

        </form>
      </div>
    </div>
  );
};
 + Math.round(129*minutes/60)}</option>)}
                    </select>
                    <p className="text-xs text-charcoal/70">60-minute minimum. Additional time is booked in 30-minute increments. GST is not charged.</p>
                  </div>
                )}
                <p className="text-sm text-charcoal/80">Standard mowing includes mowing, whipper snipping and blowing paths clear. Additional work, difficult access, overgrown grass and green-waste removal may require a separate quote.</p>
                {!requestedQuote && <label className="flex gap-2 items-center text-sm">
                  <input type="checkbox" checked={watchedValues.conditionFactors.obstacles==='high'}
                    onChange={e=>setValue('conditionFactors.obstacles',e.target.checked?'high':'low')} />
                  I need extra work, or the lawn is overgrown or hard to access
                </label>}

                <Button 
                  type="button" 
                  onClick={() => {
                    if (isQuote) setValue('date', undefined);
                    setStep(isQuote ? 5 : 4);
                  }}
                  disabled={!watchedValues.serviceType}
                  className="w-full bg-primary h-12 rounded-full font-black uppercase tracking-widest text-[10px] shadow-premium disabled:opacity-50"
                >
                  {isQuote ? 'Review Quote Request' : 'Choose a Time'} <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </CardContent>
            </Card>
          )}

          {step === 5 && (
            <Card className="border-border shadow-premium rounded-[32px] overflow-hidden bg-surface/80 backdrop-blur-sm">
              <CardHeader className="bg-primary/5 py-4 border-b border-border">
                <CardTitle className="flex items-center gap-2 font-black text-charcoal uppercase tracking-tight italic text-sm">
                  <CheckCircle2 size={16} className="text-primary" />
                  {isQuote ? 'Review Quote Request' : 'Price Summary'}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 pt-4 px-4 pb-6">
                {(() => {
                  const est = calculateEstimate();
                  return (
                    <div className="bg-background p-4 rounded-2xl border border-border space-y-3">
                      <div className="flex justify-between text-xs sm:text-[9px] font-bold text-charcoal/80 sm:text-clay sm:uppercase sm:italic border-b border-border/40 pb-2">
                        <span>Customer</span>
                        <span className="text-charcoal">{watchedValues.name}</span>
                      </div>
                      <div className="flex justify-between text-xs sm:text-[9px] font-bold text-charcoal/80 sm:text-clay sm:uppercase sm:italic">
                        <span>Service</span>
                        <div className="text-right flex flex-col items-end">
                          <span className="text-charcoal">{est.packageName}</span>
                          <span className="text-xs sm:text-[10px] text-charcoal/80 normal-case mt-1 max-w-[200px] leading-snug">
                            {mowingService(watchedValues.serviceType, est.packageName, settings?.pricing?.packageDetails?.[watchedValues.serviceType as keyof typeof settings.pricing.packageDetails]?.description).description}
                          </span>
                        </div>
                      </div>
                      <div className="flex justify-between text-xs sm:text-[9px] font-bold text-charcoal/80 sm:text-clay sm:uppercase sm:italic">
                        <span>{isQuote ? 'Booking' : 'Date'}</span>
                        <span className="text-charcoal">{isQuote ? 'No time reserved' : watchedValues.date ? new Date(watchedValues.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}</span>
                      </div>
                      <div className="border-t border-border/40 pt-2">
                        {isQuote ? (
                          <div className="flex justify-between items-center">
                            <span className="text-[10px] font-black text-primary uppercase tracking-[0.2em] italic">Custom Quote</span>
                            <span className="text-sm font-black text-clay italic">We'll be in touch</span>
                          </div>
                        ) : (
                          <>
                            <div className="flex justify-between text-[9px] text-clay mb-1">
                              <span>Service amount</span>
                              <span>${est.subtotal.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between text-[9px] text-clay mb-2">
                              <span>GST (not charged)</span>
                              <span>${est.gst.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] font-black text-primary uppercase tracking-[0.2em] italic">Total payable</span>
                              <span className="text-xl font-black text-primary">${est.total.toFixed(2)}</span>
                            </div>
                            {watchedValues.clientType === 'one_off' && <p className="text-sm font-semibold text-charcoal mt-2">Cash on arrival. Nothing is charged online.</p>}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })()}
                {isQuote && <div className="space-y-2">
                  <fieldset className="space-y-1 mb-4">
                    <legend className="text-sm font-bold mb-2">What would you like quoted? <span className="font-normal">(optional)</span></legend>
                    {PUBLIC_MOWING_EXTRAS.map(extra=>(
                      <label key={extra.id} className="flex items-center gap-2 text-sm min-h-8">
                        <input type="checkbox" checked={quoteExtras.includes(extra.id)}
                          onChange={event=>{const checked=event.target.checked;setQuoteExtras(ids=>checked?[...new Set([...ids,extra.id])]:ids.filter(id=>id!==extra.id));}} />
                        {extra.label}
                      </label>
                    ))}
                  </fieldset>
                  <Label htmlFor="quote-notes">What work do you need?</Label>
                  <Textarea id="quote-notes" {...register('notes')} aria-invalid={!!errors.notes} aria-describedby={errors.notes ? 'intake-notes-error' : undefined} placeholder={contactlessRequest ? "Tell us what needs mowing and how we can access it. Please leave out gate codes." : "Tell us the size, condition and access so we can price the work."} />
                  {errors.notes?.message && <p id="intake-notes-error" role="alert" className="text-sm text-deep-red">{errors.notes.message}</p>}
                </div>}
                {!isQuote && !bookingsOpen ? (
                  <div className="w-full rounded-2xl bg-ochre/10 border border-ochre/30 p-4 text-center">
                    <p className="text-[11px] font-black text-ochre uppercase tracking-[0.15em] italic">
                      Online bookings open {bookingSettings?.bookingIntakeOpenDate ?? '2026-06-26'}.
                    </p>
                    <p className="text-[10px] text-clay/70 mt-1">
                      You can view the form now, but bookings cannot be submitted yet.
                    </p>
                  </div>
                ) : (
                  <Button type="submit" className="w-full bg-secondary hover:bg-secondary-hover text-white h-14 rounded-full font-black uppercase tracking-[0.2em] text-[11px] shadow-premium italic" isLoading={isSubmitting}>
                    {(() => {
                      const est = calculateEstimate();
                      return isQuote ? "Send Quote Request" : "Confirm Booking";
                    })()} 
                    {(() => {
                      const est = calculateEstimate();
                      return !isQuote && <Zap size={16} className="ml-2" />;
                    })()}
                  </Button>
                )}
              </CardContent>
            </Card>
          )}

        </form>
      </div>
    </div>
  );
};
