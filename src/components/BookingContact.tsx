import { useRef, useState } from 'react';
import { MessageSquare, Phone } from 'lucide-react';
import { BOOKING_CONTACT as contact, mowingTextHref } from '@/utils/bookingContact';
import { cn } from '@/lib/utils';

export function BookingContact({ dark = false, className }: { dark?: boolean; className?: string }) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'manual' | 'keyword-copied' | 'keyword-manual'>('idle');
  const numberRef = useRef<HTMLInputElement>(null);
  const textHref = typeof navigator === 'undefined' ? contact.textHref : mowingTextHref(navigator.userAgent);

  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(contact.displayPhone.replace(/\s/g, ''));
      setCopyStatus('copied');
    } catch {
      setCopyStatus('manual');
      requestAnimationFrame(() => numberRef.current?.focus());
    }
  };

  const copyKeyword = async () => {
    try {
      await navigator.clipboard.writeText(contact.keyword);
      setCopyStatus('keyword-copied');
    } catch {
      setCopyStatus('keyword-manual');
    }
  };

  return (
    <section aria-label="Contact Dave about mowing" className={cn(
      'rounded-2xl border px-4 py-3 text-center', dark
        ? 'border-white/30 bg-charcoal text-white'
        : 'border-ochre/30 bg-white text-charcoal',
      className,
    )}>
      <p className="text-base font-bold">Prefer to call or text?</p>
      <p className="mt-1 text-base sm:text-sm leading-relaxed">
        Text <strong>{contact.keyword}</strong> to <strong>{contact.displayPhone}</strong> and Dave will reply.
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-center">
        <a href={textHref} className={cn(
          'inline-flex min-h-12 sm:min-h-11 items-center justify-center gap-2 rounded-lg px-2 sm:px-3 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
          dark ? 'bg-white text-charcoal hover:bg-white/90' : 'bg-charcoal text-white hover:bg-charcoal/90',
        )}><MessageSquare className="h-4 w-4" aria-hidden="true" /> Open Messages</a>
        <a href={contact.callHref} className={cn(
          'inline-flex min-h-12 sm:min-h-11 items-center justify-center gap-2 rounded-lg border px-2 sm:px-3 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
          dark ? 'border-white/50 text-white hover:bg-white/15' : 'border-charcoal/30 text-charcoal hover:bg-cream',
        )}><Phone className="h-4 w-4" aria-hidden="true" /> Call Dave</a>
      </div>
      <div className="mt-1 text-sm">
        <p className="mt-2 leading-relaxed">If the message is blank, type <strong>{contact.keyword}</strong> before you tap Send.</p>
        <button type="button" onClick={copyKeyword}
          className="min-h-11 rounded px-2 font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2">
          Copy {contact.keyword}
        </button>
        <span aria-hidden="true"> · </span>{' '}
        <button type="button" onClick={copyNumber}
          className="min-h-11 rounded px-2 font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2">
          Copy number
        </button>
        <div role="status">
          {copyStatus === 'keyword-copied' && <>{contact.keyword} copied. Open Messages and paste it into the message box.</>}
          {copyStatus === 'keyword-manual' && <>Couldn’t copy. Open Messages and type <strong>{contact.keyword}</strong>.</>}
          {copyStatus === 'copied' && <>Number copied. Open Messages, paste it as the recipient, then send <strong>{contact.keyword}</strong>.</>}
          {copyStatus === 'manual' && <>Press and hold to copy this number, then text <strong>{contact.keyword}</strong> in Messages.
            <input ref={numberRef} readOnly value={contact.displayPhone.replace(/\s/g, '')} aria-label="Dave’s phone number"
              onFocus={(event) => event.currentTarget.select()}
              className="mx-auto mt-2 block w-full max-w-xs rounded border border-current bg-transparent px-2 py-2 text-center text-base" />
          </>}
        </div>
      </div>
      <p className={cn('mt-2 text-xs leading-relaxed', dark ? 'text-white/85' : 'text-charcoal/80')}>
        Coming soon: online payments and automatic text and email updates. For now, Dave replies directly.
      </p>
    </section>
  );
}
