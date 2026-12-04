import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Share2 } from 'lucide-react';
import AppLogo from '@/components/AppLogo';
import { PRICING_RULES } from '@/constants';
import { useSettings } from '@/hooks/useFirebase';
import { mountIsaStandardRate } from '@/services/publicLawnPricing';
import { mowingService } from '@/utils/mowingServiceCatalog';

const bands = [
  { tone: 'ochre', aliases: ['town_block'] },
  { tone: 'gum', aliases: ['standard_yard', 'residential_standard'] },
  { tone: 'clay', aliases: ['corner_blocks', 'corner_block', 'premium_estate'] },
] as const;

const actionClass = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 py-2 font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

const publicShareUrl = 'https://grassroots-mowing-co-au.onrender.com/';

function ShareGrassRoots() {
  const [feedback, setFeedback] = useState<'idle' | 'copied' | 'manual'>('idle');
  const share = async () => {
    setFeedback('idle');
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'GrassRoots Mowing Co', url: publicShareUrl });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(publicShareUrl);
      setFeedback('copied');
    } catch {
      setFeedback('manual');
    }
  };

  return (
    <div className="mt-1 flex min-w-0 flex-col items-center">
      <button type="button" onClick={share}
        className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold text-white underline underline-offset-4 hover:bg-black/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
        <Share2 size={16} aria-hidden="true" /> Share GrassRoots with friends
      </button>
      <div role="status" className="max-w-full text-sm">
        {feedback === 'copied' && 'Link copied. Paste it into a message to share.'}
        {feedback === 'manual' && (
          <label className="block">
            Copy this link to share GrassRoots:
            <input readOnly value={publicShareUrl} onFocus={(event) => event.currentTarget.select()}
              className="mt-1 block w-full max-w-[80vw] rounded border border-white/50 bg-charcoal px-2 py-1 text-base text-white" />
          </label>
        )}
      </div>
    </div>
  );
}

export const LandingPage = () => {
  const { settings } = useSettings();
  const details = settings?.pricing?.packageDetails ?? PRICING_RULES.packageDetails ?? {};
  const services = bands.flatMap(({ aliases, tone }) => {
    const id = aliases.find((key) => {
      const pkg = details[key];
      return pkg && pkg.active !== false && (pkg.publicEnabled ?? pkg.active ?? true);
    });
    if (!id) return [];
    const price = mountIsaStandardRate(id);
    if (price === undefined) return [];
    return [{ id, price, tone, ...mowingService(id, details[id]?.name) }];
  });

  return (
    <div className="grass-public-home min-h-screen bg-[#FDFCFB] text-charcoal">
      <header className="bg-charcoal text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <Link to="/" aria-label="GrassRoots Mowing Co. home" className="inline-flex min-h-11 items-center">
            <AppLogo />
          </Link>
          <Link to="/login" className={actionClass + ' min-h-11 border border-white/35 text-sm hover:bg-white/10'}>Portal</Link>
        </div>
        <div className="cultural-values-strip" />
      </header>

      <main>
        <section aria-labelledby="landing-title" className="grass-home-hero sunrock-hero rock-overlay overflow-hidden px-4 py-8 text-center text-white sm:px-6 sm:py-12">
          <div className="relative z-10 mx-auto max-w-3xl">
            <h1 id="landing-title" className="text-3xl font-black leading-tight sm:text-5xl">GrassRoots Mowing Co</h1>
            <p className="mt-2 text-base font-semibold" style={{color:'var(--color-sand)'}}>
              Aboriginal-led lawn mowing in {settings?.serviceLocation || 'Mount Isa'}
            </p>
            <Link to="/booking?type=one_off" className={actionClass + ' mt-4 w-full max-w-xs bg-ochre text-charcoal hover:brightness-110'}>
              Book a Service <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <ShareGrassRoots />
          </div>
        </section>

        <section aria-labelledby="service-prices" className="mx-auto max-w-5xl px-4 py-7 sm:px-6 sm:py-10" id="packages">
          <h2 id="service-prices" className="text-2xl font-bold sm:text-3xl">Service packages and prices</h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-charcoal/85 sm:text-base">
            Standard mowing includes edging and blowing paths clear. Prices are for a standard mow. Cash on arrival.
          </p>
          <ul className="grass-price-list mt-4 grid grid-cols-1 gap-2 md:grid-cols-3 md:gap-3">
            {services.map((service) => (
              <li key={service.id} className="min-w-0">
                <Link to={'/booking?package='+encodeURIComponent(service.id)} data-yard-tone={service.tone}
                  className="grass-yard-card flex min-h-20 items-center justify-between gap-3 rounded-xl border border-ochre/30 bg-white px-3 py-3 hover:border-ochre focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-4">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold leading-tight">{service.name}</h3>
                    <p className="mt-1 text-sm leading-snug text-charcoal/80">{service.description}</p>
                  </div>
                  <span className="shrink-0 text-xl font-black leading-tight tabular-nums">${service.price}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link to="/booking?package=custom" className={actionClass + ' bg-charcoal text-white hover:bg-charcoal/90'}>Request a quote</Link>
            <Link to="/packages" className="inline-flex min-h-11 items-center rounded-md font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2">All service details</Link>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-charcoal/85">Acreage, garden work, and extras are quoted separately.</p>
          <p className="mt-4 text-sm leading-relaxed">
            <Link to="/booking?package=custom&amp;visit=contactless" className="font-bold underline underline-offset-4">Request a contactless visit</Link>
            {' '}if you won’t be home. We’ll agree on access and payment before the visit.
          </p>
        </section>
      </main>

      <footer className="border-t border-ochre/25 bg-charcoal px-4 py-6 text-white sm:px-6">
        <div className="mx-auto max-w-5xl">
          <section aria-labelledby="acknowledgement-heading">
            <h2 id="acknowledgement-heading" className="text-base font-bold">Acknowledgement of Country</h2>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-white/85">
              GrassRoots Mowing Co acknowledges the Traditional Custodians of the country we live and work on. We pay our respects to Elders past, present, and emerging, and acknowledge their deep and continuing connection to the land, water, and community.
            </p>
          </section>
          <nav aria-label="Footer links" className="mt-3 flex flex-wrap gap-x-5 text-sm">
            <Link to="/login?intendedRole=client" className="inline-flex min-h-11 items-center underline underline-offset-4">Client portal</Link>
            <Link to="/login" className="inline-flex min-h-11 items-center underline underline-offset-4">Other portals</Link>
            <Link to="/privacy" className="inline-flex min-h-11 items-center underline underline-offset-4">Privacy</Link>
            <Link to="/terms" className="inline-flex min-h-11 items-center underline underline-offset-4">Terms</Link>
          </nav>
          <div className="mt-4 border-t border-white/20 pt-4 text-sm text-white/85">
            <p>Designed and developed by Grassroots Photography.</p>
            <p>© 2026 Grassroots Photography. All rights reserved.</p>
            <Link to="/app-builds" className="inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4">Want an app like this?</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
