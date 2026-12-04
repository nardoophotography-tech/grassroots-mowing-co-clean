import { BookingContact } from '@/components/BookingContact';
import * as React from 'react';
import { useSearchParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { CheckCircle, Home, ShieldCheck, ArrowLeft, Loader2, Download, FileText } from 'lucide-react';
import { motion } from 'motion/react';
import { Button } from '@/components/ui/Button';
import { doc, getDocFromServer } from 'firebase/firestore';
import { db } from '@/firebase';
import { receiptResult } from '@/utils/bookingIntake';
import { PaymentOptions } from '@/components/PaymentOptions';

export const BookingSuccess = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const jobId = searchParams.get('jobId');
  const invoiceId = searchParams.get('invoiceId');
  // For a guest, the route can only confirm a write whose success this flow
  // witnessed, or a record the viewer can read. Query parameters are not proof.
  const acknowledged = useLocation().state?.receipt;
  const ref = jobId ? 'job:' + jobId : invoiceId ? 'invoice:' + invoiceId : '';
  const [checked, setChecked] = React.useState<{ ref: string; record: any } | null>(null);
  const checkedHere = checked?.ref === ref;
  const data = checkedHere ? checked?.record : null;
  const receipt = receiptResult({jobId,invoiceId,acknowledged,record:data});

  React.useEffect(() => {
    if (!jobId && !invoiceId) return;
    if (jobId && acknowledged?.id === jobId && acknowledged?.kind === 'quote') return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async (tries: number) => {
      try {
        const snap = await getDocFromServer(doc(db, jobId ? 'jobs' : 'invoices', (jobId || invoiceId)!));
        if (!active) return;
        const record = snap.exists() ? snap.data() : null;
        setChecked({ref,record});
        if (record && !record.invoicePdfUrl && tries < 4) timer = setTimeout(() => void read(tries+1), 3000);
      } catch {
        if (active) setChecked({ref,record:null});
      }
    };
    void read(0);
    const initialTimeout = setTimeout(() => {
      if (active) setChecked(old => old?.ref === ref ? old : {ref,record:null});
    }, 8000);
    return () => {active = false; clearTimeout(timer); clearTimeout(initialTimeout);};
  }, [jobId, invoiceId, ref, acknowledged?.id, acknowledged?.kind]);

  if (receipt === 'quote') return (
    <main className="min-h-screen bg-cream flex items-center justify-center p-6">
      <section className="w-full max-w-md rounded-3xl bg-white border border-ochre/10 p-8 shadow-2xl text-center">
        <CheckCircle className="h-12 w-12 mx-auto mb-5 text-primary" aria-hidden="true" />
        <h1 className="text-3xl font-serif text-charcoal mb-4">Quote request received</h1>
        <p className="text-charcoal/80 mb-4">We’ll review the work and get back to you. No time has been booked and no payment is due.</p>
        {jobId && <p className="mb-6 text-sm">Reference: <strong>{jobId.slice(-8).toUpperCase()}</strong></p>}
        <BookingContact className="mb-5" />
        <Link to="/" className="text-primary underline">Back to GrassRoots</Link>
      </section>
    </main>
  );

  if (ref && !checkedHere && receipt === 'unknown') return (
    <main className="min-h-screen bg-cream flex flex-col items-center justify-center p-6" aria-live="polite">
      <Loader2 className="h-8 w-8 text-ochre animate-spin mb-4" aria-hidden="true" />
      <p className="text-charcoal font-serif">Checking your reference…</p>
    </main>
  );

  if (receipt === 'unknown') return (
    <main className="min-h-screen bg-cream flex items-center justify-center p-6">
      <section className="w-full max-w-md rounded-3xl bg-white border border-ochre/10 p-8 shadow-2xl">
        <h1 className="text-3xl font-serif text-charcoal mb-4">We couldn’t verify this request</h1>
        <p className="text-charcoal/80 mb-4">This doesn’t mean your booking failed. If you just submitted it, check for a message from GrassRoots or contact us before trying again.</p>
        {(jobId || invoiceId) && <p className="mb-5 text-sm">Reference: {(jobId || invoiceId)!.slice(-8).toUpperCase()}</p>}
        <BookingContact className="mb-5" />
        <Link to="/" className="text-primary underline">Back to GrassRoots</Link>
      </section>
    </main>
  );

  const isPaid = data?.paymentStatus === 'paid' || data?.paymentStatus === 'successful' || data?.status === 'paid';
  const verifiedCashAcknowledgement = !data && receipt === 'booking' && jobId &&
    acknowledged?.id === jobId && acknowledged?.kind === 'booking' && acknowledged.payOnArrival === true;
  const paidOnArrival = !isPaid && (data?.paymentStatus === 'pending-cash' || data?.paymentMethod === 'cash' || verifiedCashAcknowledgement);
  return (
    <div className="min-h-screen bg-cream flex items-center justify-center p-6 relative overflow-hidden">
      <div className="absolute top-4 left-4 flex gap-2 z-20">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate('/')}
          className="text-ochre hover:bg-ochre/10 h-10 w-10 rounded-full border border-ochre/20 p-0 flex items-center justify-center"
          title="Home"
        >
          <Home className="h-4 w-4" />
        </Button>
      </div>
      
      {/* Background patterns */}
      <div className="absolute inset-0 cultural-pattern opacity-5" />
      
      <motion.div 
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="max-w-md w-full bg-white rounded-3xl p-12 shadow-2xl relative z-10 border border-ochre/10 text-center"
      >
        <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-8 text-green-600">
          <CheckCircle className="h-10 w-10" />
        </div>
        
        <h1 className="text-3xl font-serif text-charcoal mb-4">{isPaid ? 'Payment confirmed' : receipt === 'invoice' ? 'Invoice found' : 'Booking confirmed'}</h1>
        <p className="text-charcoal/60 mb-8 leading-relaxed text-sm">
          {isPaid
            ? 'Your payment was recorded.'
            : receipt === 'invoice' ? 'Payment hasn’t been confirmed for this invoice.'
            : paidOnArrival ? 'Your booking is saved. Pay on arrival.'
            : 'Your booking is saved. Payment hasn’t been confirmed yet.'}
        </p>

        <div className="bg-ochre/5 p-6 rounded-2xl mb-8 border border-ochre/10 text-left">
          <div className="mb-4">
            <span className="text-[10px] font-bold text-ochre uppercase tracking-widest block mb-1">Reference</span>
            <p className="text-lg font-mono font-bold text-charcoal">{(jobId || invoiceId || '').slice(-8).toUpperCase()}</p>
          </div>
          
          {data?.address && (
            <div className="mb-4">
              <span className="text-[10px] font-bold text-ochre uppercase tracking-widest block mb-1">Service Location</span>
              <p className="text-sm text-charcoal/80 font-medium leading-tight">{data.address}</p>
            </div>
          )}

          <div className="flex justify-between items-end border-t border-ochre/10 pt-4 mt-2">
            <div>
              <span className="text-[10px] font-bold text-ochre uppercase tracking-widest block mb-1">Status</span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-[9px] font-bold uppercase tracking-wider">
                {isPaid ? 'Paid' : paidOnArrival ? 'Pay on arrival' : 'Payment not confirmed'}
              </span>
            </div>
            {data?.amountPaid && (
              <div className="text-right">
                <span className="text-[10px] font-bold text-ochre uppercase tracking-widest block mb-1">Amount</span>
                <p className="text-xl font-bold text-charcoal">${data.amountPaid.toFixed(2)}</p>
              </div>
            )}
          </div>
        </div>

        {!isPaid && !paidOnArrival && <PaymentOptions className="mb-8 text-left" />}
        {receipt === 'booking' && <BookingContact className="mb-6" />}

        <div className="space-y-3">
          {data?.invoicePdfUrl ? (
            <Button 
              variant="outline"
              onClick={() => window.open(data.invoicePdfUrl, '_blank')}
              className="w-full border-ochre/20 text-ochre hover:bg-ochre/5 h-12 rounded-xl font-bold flex items-center justify-center gap-2"
            >
              <Download className="h-4 w-4" />
              Download Tax Invoice
            </Button>
          ) : (
            invoiceId && (
              <Button 
                variant="outline"
                onClick={() => navigate(`/pay/${invoiceId}`)}
                className="w-full border-ochre/20 text-ochre hover:bg-ochre/5 h-12 rounded-xl font-bold flex items-center justify-center gap-2"
              >
                <FileText className="h-4 w-4" />
                View Invoice Details
              </Button>
            )
          )}

          <Button 
            onClick={() => navigate('/dashboard')}
            className="w-full bg-primary hover:bg-primary/90 text-white h-12 rounded-xl font-black uppercase tracking-widest flex items-center justify-center gap-2 shadow-lg shadow-primary/20"
          >
            <ShieldCheck className="h-4 w-4" />
            Go to My Bookings
          </Button>
          
          <Link to="/" className="inline-block text-primary text-[10px] font-black uppercase tracking-widest mt-4 hover:underline">
            Back to Website
          </Link>
        </div>
      </motion.div>
    </div>
  );
};
