import { MessageSquare, Phone } from 'lucide-react';
import { BOOKING_CONTACT as contact } from '@/utils/bookingContact';
import { cn } from '@/lib/utils';

export function BookingContact({ dark = false, className }: { dark?: boolean; className?: string }) {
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
        <a href={contact.textHref} className={cn(
          'inline-flex min-h-12 sm:min-h-11 items-center justify-center gap-2 rounded-lg px-2 sm:px-3 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
          dark ? 'bg-white text-charcoal hover:bg-white/90' : 'bg-charcoal text-white hover:bg-charcoal/90',
        )}><MessageSquare className="h-4 w-4" aria-hidden="true" /> Text {contact.keyword}</a>
        <a href={contact.callHref} className={cn(
          'inline-flex min-h-12 sm:min-h-11 items-center justify-center gap-2 rounded-lg border px-2 sm:px-3 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
          dark ? 'border-white/50 text-white hover:bg-white/15' : 'border-charcoal/30 text-charcoal hover:bg-cream',
        )}><Phone className="h-4 w-4" aria-hidden="true" /> Call Dave</a>
      </div>
      <p className={cn('mt-2 text-xs leading-relaxed', dark ? 'text-white/85' : 'text-charcoal/80')}>
        Coming soon: online payments and automatic text and email updates. For now, Dave replies directly.
      </p>
    </section>
  );
}
