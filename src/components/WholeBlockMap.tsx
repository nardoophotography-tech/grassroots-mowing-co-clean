import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './WholeBlockMap.css';
import { addressWhere, getAddresses, getLots, getMapNumbers, LOT_SOURCE, STREET_TILES, type AddressMatch, type Lot } from '@/utils/queenslandLots';

const mountIsa = L.latLng(-20.7257, 139.4927);
const unproject = (x:number,y:number) => L.CRS.EPSG3857.unproject(L.point(x,y));
const lotZoom = 17;
const fmt = new Intl.NumberFormat('en-AU',{maximumFractionDigits:2});
const btn = 'min-h-11 min-w-11 rounded-lg border border-charcoal/30 bg-white px-2 font-semibold focus-visible:outline focus-visible:outline-2';
const stop = (c: AbortController) => c.abort();
function LotPicker({address,suburb,onPick}:{address:string;suburb:string;onPick?:(lot:Lot)=>void}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const parcels = useRef<L.LayerGroup | null>(null);
  const choose = useRef<(lot:Lot)=>void>(()=>{});
  const [view,setView] = useState<{box:string;zoom:number}>();
  const [map,setMap] = useState<{lots:Lot[];limited:boolean;key:string}>();
  const [numbers,setNumbers] = useState<{key:string; points:Awaited<ReturnType<typeof getMapNumbers>>}>();
  const [tileUnavailable,setTileUnavailable] = useState(false);
  const [retry,setRetry] = useState(0);
  const [mapError,setMapError] = useState(false);
  const [selected,setSelected] = useState<Lot>();
  const [matches,setMatches] = useState<AddressMatch[]>([]);
  const [searchStatus,setSearchStatus] = useState('');
  const [highlight,setHighlight] = useState('');
  const request = useRef<AbortController | null>(null);
  const box = view?.box;
  const current = map?.key===box ? map : undefined;
  useEffect(()=>{
    const element=container.current;
    if(!element)return;
    const m=L.map(element,{minZoom:13,maxZoom:20,zoomControl:false,scrollWheelZoom:false}).setView(mountIsa,17);
    mapRef.current=m;
    L.control.zoom({position:'topright'}).addTo(m);
    L.control.scale({position:'bottomleft',imperial:false}).addTo(m);
    const tiles=L.tileLayer(STREET_TILES,{
      maxNativeZoom:19,keepBuffer:3,noWrap:true,
      attribution:'Basemap © State of Queensland',referrerPolicy:'no-referrer'
    }).addTo(m);
    let tilesFailed=0, tilesLoaded=0;
    tiles.on('loading',()=>{tilesFailed=0;tilesLoaded=0;});
    tiles.on('tileload',()=>{tilesLoaded++;});
    tiles.on('tileerror',()=>{tilesFailed++;});
    tiles.on('load',()=>setTileUnavailable(tilesFailed>0 && tilesLoaded===0));
    parcels.current=L.layerGroup().addTo(m);
    const sync=()=>{
      const b=m.getBounds(), sw=L.CRS.EPSG3857.project(b.getSouthWest()), ne=L.CRS.EPSG3857.project(b.getNorthEast());
      setView({box:[sw.x,sw.y,ne.x,ne.y].map(n=>n.toFixed(2)).join(','),zoom:m.getZoom()});
    };
    const wheel=(e:WheelEvent)=>{
      if(!e.ctrlKey&&!e.metaKey)return;
      e.preventDefault();
      const point=m.mouseEventToContainerPoint(e);
      m.setZoomAround(point,m.getZoom()+(e.deltaY<0?1:-1));
    };
    element.addEventListener('wheel',wheel,{passive:false});
    m.on('moveend',sync);sync();
    const observer=new ResizeObserver(()=>m.invalidateSize({pan:false,debounceMoveend:true}));
    observer.observe(element);
    return ()=>{
      observer.disconnect();
      element.removeEventListener('wheel',wheel);
      m.remove(); mapRef.current=null; parcels.current=null;
    };
  },[]);
  useEffect(()=>{
    if(!view||view.zoom<lotZoom){setMapError(false);return;}
    const {box,zoom}=view;
    const c=new AbortController();
    let limit:ReturnType<typeof setTimeout>|undefined;
    setMapError(false);
    const debounce=setTimeout(()=>{
      limit=setTimeout(()=>c.abort('timeout'),14000);
      getLots(box,c.signal).then(x=>{
        if(c.signal.aborted)return;
        setMap({...x,key:box});
        if(zoom>=18)void getMapNumbers(box,c.signal).then(points=>{
          if(!c.signal.aborted)setNumbers({key:box,points});
        }).catch(()=>{});
      }).catch(()=>{
        if(!c.signal.aborted||c.signal.reason==='timeout')setMapError(true);
      });
    },150);
    return ()=>{clearTimeout(debounce);clearTimeout(limit);stop(c);};
  },[view,retry]);
  choose.current=(lot)=>{
    setSelected(lot);onPick?.(lot);if(onPick)setSearchStatus('Block selected.');
  };
  useEffect(()=>{
    const layer=parcels.current;
    if(!layer)return;
    layer.clearLayers();
    if(!view||view.zoom<lotZoom||!current)return;
    current.lots.forEach(lot=>{
      const focused=selected?.id===lot.id||highlight===lot.id;
      const polygon=L.polygon(lot.rings.map(r=>r.map(([x,y])=>unproject(x,y))),{
        color:focused?'#763f07':'#274b42',weight:focused?3:1.2,opacity:.85,
        fillColor:focused?'#d19738':'#265b4a',fillOpacity:focused?.35:.06
      }).on('click',()=>choose.current(lot)).addTo(layer);
      polygon.getElement()?.setAttribute('data-lot',lot.id);
    });
    if(numbers?.key===box)numbers.points.forEach(n=>{
      const label=document.createElement('span');label.textContent=n.number;label.dataset.mapNumber=n.number;
      L.marker(unproject(n.x,n.y),{
        icon:L.divIcon({className:'grass-map-house-number',html:label,iconSize:[28,16],iconAnchor:[14,8]}),
        interactive:false,keyboard:false
      }).addTo(layer);
    });
  },[box,current,numbers,selected?.id,highlight,view]);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{
    request.current?.abort();
    setMatches([]); setHighlight(''); setSelected(undefined); setSearchStatus('');
  },[address,suburb]);
  const go=(m:AddressMatch)=>{
    mapRef.current?.setView(unproject(m.x,m.y),18);setHighlight(m.lot);setSelected(undefined);
    setSearchStatus('Select the outlined block on the map to confirm.');
  };
  const search=async()=>{
    const where=addressWhere(address);
    if (!where){setSearchStatus('Enter a house number and street in Property address, or pick on the map below.');return;}
    request.current?.abort();
    const c=new AbortController();request.current=c;
    const limit=setTimeout(()=>c.abort('timeout'),16000);
    setMatches([]);setHighlight('');setSelected(undefined);setSearchStatus('Finding your address…');
    try {
      const results=await getAddresses(where,suburb,c.signal);
      if(c.signal.aborted)return;
      if(results.length===1)go(results[0]);
      else if(results.length>1){setMatches(results);setSearchStatus('Choose the matching address.');}
      else setSearchStatus('No exact house address found. You can pick the block on the map or keep booking.');
    } catch {if(!c.signal.aborted||c.signal.reason==='timeout')setSearchStatus('Address lookup unavailable. You can still book.');}
    finally {clearTimeout(limit);}
  };
  return <div className="space-y-3 pb-3">
    <p className="text-sm">Drag to move, pinch or tap + and − to zoom, then tap your block.</p>
    <div className="flex flex-wrap gap-2">
      {addressWhere(address) && <button type="button" onClick={search} className={btn}>Find my address</button>}
      <button type="button" onClick={()=>mapRef.current?.setView(mountIsa,17)} className={btn}>Back to Mount Isa</button>
    </div>
    <p className="text-sm" role="status">{searchStatus}</p>
    {matches.length>1 && <ul className="max-h-36 overflow-auto">{matches.map(m=><li key={m.address+m.lot}><button type="button" className="min-h-11 underline text-left" onClick={()=>go(m)}>{m.address} ({m.lot})</button></li>)}</ul>}
    <div ref={container} role="region" aria-label="Selectable lot boundaries" tabIndex={0}
      className="grass-property-map relative z-0 h-[clamp(320px,54dvh,430px)] w-full rounded-xl border border-charcoal/30 bg-cream focus-visible:outline-2" />
    <p role="status" className="text-sm">{tileUnavailable?'Background map unavailable. You can still type your address.':mapError?'Blocks unavailable. You can still type your address.':!view||view.zoom<lotZoom?'Zoom in to see individual blocks.':!current?'Loading blocks…':current.limited?'Zoom in to show all blocks in this area.':!current.lots.length?'No blocks found in this view. Try moving the map.':''}</p>
    {mapError && <button type="button" className={btn} onClick={()=>setRetry(n=>n+1)}>Retry map</button>}
    {!!current?.lots.length && <label className="block text-sm">Or choose a lot number
      <select className="ml-2 min-h-11 max-w-full rounded border bg-white px-2 text-charcoal" value={current.lots.some(l=>l.id===selected?.id)?selected?.id:''} onChange={e=>{const lot=current.lots.find(l=>l.id===e.target.value);if(lot)choose.current(lot);else setSelected(undefined)}}>
        <option value="">Choose a lot</option>{current.lots.map(l=><option key={l.id} value={l.id}>{l.id}</option>)}
      </select>
    </label>}
    {selected && !onPick && <div role="status" className="rounded-lg bg-cream p-3">
      <strong>{selected.area===null?'Recorded block size unavailable':`Whole block: ${fmt.format(selected.area)} m²`}</strong>
      <div className="text-xs">Lot/plan: {selected.id}. For properties with more than one lot, this is the selected lot only.</div>
    </div>}
    <p className="text-xs">The area shown is the whole block, not just the lawn. Map guide only, not a survey. Source: <a className="underline" href={LOT_SOURCE} target="_blank" rel="noreferrer">State of Queensland, land parcel records</a> (<a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>).</p>
  </div>;
}
export function WholeBlockMap({address,suburb,onPick,label}:{address:string;suburb:string;onPick?:(lot:Lot)=>void;label?:string}) {
  const [open,setOpen] = useState(false);
  return <details className="rounded-xl border border-ochre/30 bg-white px-3 text-charcoal" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer py-3 font-semibold">{label ?? 'Find my block size on the map (optional)'}</summary>
    {open && <LotPicker address={address} suburb={suburb} onPick={onPick} />}
  </details>;
}
