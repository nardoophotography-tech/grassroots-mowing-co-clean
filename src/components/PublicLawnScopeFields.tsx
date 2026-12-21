import * as React from 'react';
import { LAWN_SIZE_OPTIONS, type LawnScopeDraft } from '@/services/publicLawnScope';

type Props = {
  value: LawnScopeDraft;
  onChange: React.Dispatch<React.SetStateAction<LawnScopeDraft>>;
  kind: 'incomplete' | 'quote' | 'booking';
  total: number | null;
};

const controlClass = 'w-full rounded-lg border border-charcoal/20 bg-white p-3 text-sm';

export function PublicLawnScopeFields({ value, onChange, kind, total }: Props) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-charcoal/80">
        Choose what needs mowing. Standard service includes mowing, whipper snipping and blowing paths clear.
      </p>
      <div className="space-y-1">
        <label className="block text-sm font-bold" htmlFor="lawn-size">Mown lawn area</label>
        <select id="lawn-size" className={controlClass} value={value.size || ''}
          onChange={e => onChange(old => ({ ...old, size: e.target.value as LawnScopeDraft['size'] }))}>
          <option value="" disabled>Select an area</option>
          {LAWN_SIZE_OPTIONS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          <option value="over_500">Over 500 m²</option>
          <option value="unsure">Not sure</option>
        </select>
        <p className="text-xs text-charcoal/70">Estimate the grassed area only, excluding the house and driveway.</p>
      </div>
      <div className="space-y-1">
        <label className="block text-sm font-bold" htmlFor="grass-condition">Grass condition</label>
        <select id="grass-condition" className={controlClass} value={value.grass || ''}
          onChange={e => onChange(old => ({ ...old, grass: e.target.value as LawnScopeDraft['grass'] }))}>
          <option value="" disabled>Select a condition</option>
          <option value="maintained">Regularly maintained</option>
          <option value="overgrown">Long or overgrown</option>
          <option value="unsure">Not sure</option>
        </select>
      </div>
      <div className="space-y-1">
        <label className="block text-sm font-bold" htmlFor="lawn-access">Access</label>
        <select id="lawn-access" className={controlClass} value={value.access || ''}
          onChange={e => onChange(old => ({ ...old, access: e.target.value as LawnScopeDraft['access'] }))}>
          <option value="" disabled>Select access</option>
          <option value="easy">Easy access, mostly level</option>
          <option value="difficult">Tight gates, steep slopes or obstacles</option>
          <option value="unsure">Not sure</option>
        </select>
      </div>
      <div className="space-y-1">
        <label className="block text-sm font-bold" htmlFor="lawn-frequency">How often?</label>
        <select id="lawn-frequency" className={controlClass} value={value.frequency || 'one-off'}
          onChange={e => onChange(old => ({ ...old, frequency: e.target.value as LawnScopeDraft['frequency'] }))}>
          <option value="one-off">One visit</option>
          <option value="fortnightly">Fortnightly</option>
          <option value="weekly">Weekly</option>
        </select>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={Boolean(value.extras)}
          onChange={e => onChange(old => ({ ...old, extras: e.target.checked }))} />
        <span>I need extra work such as hedge trimming or green-waste removal.</span>
      </label>
      <div aria-live="polite" className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
        {kind === 'booking' && total !== null ? (
          <>
            <p className="text-sm font-semibold text-charcoal">Total for this visit</p>
            <p className="text-3xl font-black text-primary">{'$'}{total.toFixed(2)}</p>
            <p className="text-sm text-charcoal/80">For the selected standard lawn work. Review before confirming.</p>
          </>
        ) : kind === 'quote' ? (
          <>
            <p className="text-lg font-bold text-charcoal">A custom quote is needed</p>
            <p className="text-sm text-charcoal/80">Send your request for a price. No time is reserved and no payment is taken.</p>
          </>
        ) : <p className="text-sm text-charcoal/80">Select the lawn area, condition and access to see your price.</p>}
      </div>
    </div>
  );
}
