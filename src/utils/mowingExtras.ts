export const PUBLIC_MOWING_EXTRAS = [
  {id:'clip-collection',label:'Grass clipping collection',detail:'Bag clippings from the mow for your suitable bin.'},
  {id:'weed-bed-tidy',label:'Hand weeding and garden-bed tidy',detail:'Hand weed and tidy a small garden bed or path edge.'},
  {id:'hedges-pruning',label:'Hedge trimming and light pruning',detail:'Tell us the length, height and access.'},
  {id:'overgrowth-cleanup',label:'Overgrown lawns and yard clean-ups',detail:'For long grass, brush cutting or larger clean-ups.'},
  {id:'green-waste',label:'Green-waste removal',detail:'Off-site disposal quoted by load and type of waste.'},
  {id:'mulch',label:'Garden-bed mulching',detail:'Quote depends on the area, material and access.'},
] as const;
export function mowingExtra(id?:string|null) {
  return PUBLIC_MOWING_EXTRAS.find(item=>item.id===id);
}
export function mowingQuoteLink(id:string) {
  if (!mowingExtra(id)) return '/booking?package=custom';
  return '/booking?package=custom&extra='+encodeURIComponent(id);
}
export function mowingQuoteNotes(categories:readonly string[],details:string) {
  const names=[...new Set(categories)].flatMap(id=>mowingExtra(id)?.label||[]);
  return names.length ? 'Requested extras: '+names.join(', ')+'.\n\n'+details.trim() : details.trim();
}
export function publicPhone(value?:string|null) {
  const s=value?.trim()||'';
  const digits=s.replace(/\D/g,'');
  return /^(?:0\d{9}|61\d{9})$/.test(digits) && !/^04(?:00){4}$/.test(digits) ? s : '';
}
