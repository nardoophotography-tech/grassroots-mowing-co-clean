import { useState } from 'react';
import { Link } from 'react-router-dom';

const services = [
  { title: 'Booking and quote apps', text: 'Let customers request a quote, choose a service or book an available time.' },
  { title: 'Maps and address tools', text: 'Help customers find a property and give businesses the location details they need.' },
  { title: 'Online stores', text: 'Build a storefront with product pages, order enquiries and checkout options suited to your business.' },
  { title: 'Business dashboards', text: 'Organise jobs, calendars, customer records and invoices in one place.' },
  { title: 'Customer updates and payments', text: 'Plan and build reminders, invoices or remote payment flows around the providers you use.' },
  { title: 'Improve an existing app', text: 'Make a website or app clearer, faster to use and easier to use on a phone.' },
];

export function AppBuilds() {
  const [idea,setIdea] = useState('');
  const [service,setService] = useState('');
  const [brief,setBrief] = useState('');
  const [copied,setCopied] = useState(false);

  return <main className="min-h-screen bg-[#FDFCFB] text-charcoal">
    <header className="bg-charcoal px-4 py-8 text-white sm:px-6 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <Link to="/" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Back to GrassRoots</Link>
        <p className="mt-4 text-sm font-semibold text-[#f0d7a0]">Grassroots Photography</p>
        <h1 className="mt-2 text-3xl font-bold sm:text-5xl">Want an app like GrassRoots?</h1>
        <p className="mt-3 max-w-2xl leading-relaxed text-white/90">I’m Dave, an Aboriginal photographer with over 15 years’ experience working on the Gold Coast. Through Grassroots Photography, I also design and build web apps for businesses. Start with something like GrassRoots or bring your own idea.</p>
      </div>
    </header>
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <section aria-labelledby="app-build-services">
        <h2 id="app-build-services" className="text-2xl font-bold">What we can build</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {services.map(({title,text})=><li key={title} className="rounded-xl border border-ochre/30 bg-white p-4">
            <h3 className="font-bold">{title}</h3><p className="mt-1 text-sm leading-relaxed">{text}</p>
          </li>)}
        </ul>
      </section>
      <section aria-labelledby="app-idea" className="mt-8 rounded-2xl border border-ochre/30 bg-white p-4 sm:p-6">
        <h2 id="app-idea" className="text-xl font-bold">Put your app idea into words</h2>
        <p className="mt-1 text-sm">Create a short project brief you can copy and share. Nothing is submitted or stored by this form.</p>
        <div className="mt-4 space-y-3">
          <label className="block text-sm font-semibold">What are you interested in?
            <select className="mt-1 block min-h-11 w-full rounded-lg border border-charcoal/35 bg-white px-3 text-base" value={service} onChange={e=>{setService(e.target.value);setBrief('');setCopied(false)}}>
              <option value="">Choose an option (optional)</option>{services.map(s=><option key={s.title}>{s.title}</option>)}<option>Something different</option>
            </select>
          </label>
          <label className="block text-sm font-semibold">What should your app do?
            <textarea maxLength={1200} rows={4} className="mt-1 block w-full rounded-lg border border-charcoal/35 px-3 py-2 text-base" value={idea}
              onChange={e=>{setIdea(e.target.value);setBrief('');setCopied(false)}} placeholder="For example: let customers book appointments and let me see all bookings in one calendar." />
          </label>
          <button type="button" disabled={!idea.trim()} onClick={()=>setBrief(['App build enquiry',service && 'Interested in: '+service,'My idea: '+idea.trim()].filter(Boolean).join('\n\n'))}
            className="min-h-11 rounded-lg bg-charcoal px-4 font-semibold text-white disabled:opacity-60">Create my brief</button>
          {brief && <div>
            <label className="block text-sm font-semibold">Your brief
              <textarea readOnly rows={5} value={brief} onFocus={e=>e.currentTarget.select()} className="mt-1 block w-full rounded-lg border border-charcoal/35 p-2 text-base" />
            </label>
            <button type="button" className="min-h-11 font-semibold underline" onClick={async()=>{try{await navigator.clipboard.writeText(brief);setCopied(true)}catch{setCopied(false)}}}>Copy my brief</button>
            <p className="text-sm" role="status">{copied?'Copied. You can paste it into a message.':'You can also select and copy the text above.'}</p>
          </div>}
        </div>
      </section>
      <footer className="mt-8 border-t border-ochre/25 pt-4 text-sm">© 2026 Grassroots Photography. All rights reserved.</footer>
    </div>
  </main>;
}
