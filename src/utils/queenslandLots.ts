export const LOT_SOURCE = 'https://spatial-gis.information.qld.gov.au/arcgis/rest/services/PlanningCadastre/QSCF_LandParcelPropertyFramework/MapServer';
export const STREET_MAP = 'https://spatial-gis.information.qld.gov.au/arcgis/rest/services/Basemaps/QldBase_Colour/MapServer/export';
export const STREET_TILES = 'https://spatial-gis.information.qld.gov.au/arcgis/rest/services/Basemaps/QldBase_Colour/MapServer/tile/{z}/{y}/{x}';
type XY = [number, number];
export type Lot = { id: string; area: number | null; rings: XY[][] };
export type AddressMatch = { address: string; lot: string; x: number; y: number };
export function toMapPoint(longitude: number, latitude: number): XY {
  const k = Math.PI / 180;
  return [6378137 * longitude * k, 6378137 * Math.log(Math.tan(Math.PI / 4 + latitude * k / 2))];
}
const squareMetres = (area: unknown, unit: unknown) => {
  if (typeof area !== 'number' || !Number.isFinite(area) || area <= 0) return null;
  if (typeof unit !== 'string') return null;
  const name = unit.trim().toLowerCase();
  if (['square meter','square metre','square meters','square metres','m²','m2'].includes(name)) return area;
  if (['hectare','hectares','ha'].includes(name)) return area * 10000;
  return null;
};
export function decodeLots(features: any[]): Lot[] {
  const lots = new Map<string, Lot>();
  for (const { attributes: a, geometry } of features) {
    const id = a?.lotplan;
    if (typeof id !== 'string' || !/^[A-Z0-9]{2,20}$/i.test(id) || !Array.isArray(geometry?.rings)) continue;
    const rings = geometry.rings.filter((ring: any) => Array.isArray(ring) && ring.length >= 4 &&
      ring.every((v: any) => Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1])));
    if (!rings.length) continue;
    const area = squareMetres(a.statedarea, a.statedareaunit);
    const prior = lots.get(id);
    lots.set(id, { id, area: prior && prior.area !== area ? null : area, rings: [...(prior?.rings ?? []), ...rings] });
  }
  return [...lots.values()];
}
export function addressWhere(raw: string): string | null {
  const street = raw.trim().split(',')[0].toUpperCase().replace(/\./g, '').replace(/\s+/g, ' ');
  const m = /^(\d{1,5}[A-Z]?(?:-\d{1,5}[A-Z]?)?) ([A-Z0-9][A-Z0-9 '\-]{1,74})$/.exec(street);
  if (!m) return null;
  const aliases: Record<string, string> = { ST:'STREET', RD:'ROAD', DR:'DRIVE', AV:'AVENUE', AVE:'AVENUE', CT:'COURT', CRES:'CRESCENT', PL:'PLACE', PDE:'PARADE', TCE:'TERRACE', HWY:'HIGHWAY' };
  const name = m[2].replace(/\b[A-Z]+$/, word => aliases[word] ?? word).replace(/'/g, "''");
  return `UPPER(local_authority)='MOUNT ISA CITY' AND UPPER(street_number)='${m[1]}' AND UPPER(street_full)='${name}' AND unit_number IS NULL`;
}
async function query(layer: number, params: Record<string, string>, signal: AbortSignal) {
  const url = new URL(`${LOT_SOURCE}/${layer}/query`);
  url.search = new URLSearchParams({ f:'json', ...params }).toString();
  const r = await fetch(url, { signal, credentials:'omit', referrerPolicy:'no-referrer' });
  if (!r.ok) throw Error('Lookup unavailable');
  const j = await r.json();
  if (j.error || !Array.isArray(j.features)) throw Error('Lookup unavailable');
  return j as { features: any[]; exceededTransferLimit?: boolean };
}
export async function getLots(box: string, signal: AbortSignal) {
  const j = await query(120,{where:"is_base='Yes' AND is_volumetric='No'",geometry:box,geometryType:'esriGeometryEnvelope',inSR:'3857',outSR:'3857',outFields:'lotplan,statedarea,statedareaunit',returnGeometry:'true',resultRecordCount:'230'},signal);
  return { lots:decodeLots(j.features), limited:!!j.exceededTransferLimit };
}
export async function getAddresses(where: string, suburb: string, signal: AbortSignal): Promise<AddressMatch[]> {
  const j = await query(0,{where,outFields:'address,lotplan,locality,latitude,longitude',returnGeometry:'false',resultRecordCount:'50'},signal);
  if (j.exceededTransferLimit) return [];
  const key = suburb.trim().toUpperCase();
  const generic = !key || key === 'MOUNT ISA' || key === 'MOUNT ISA CITY';
  const found = new Map<string, AddressMatch>();
  for (const { attributes:a } of j.features) {
    const area = String(a?.locality ?? '').split(' (')[0].toUpperCase();
    if (!generic && area !== key) continue;
    if (typeof a?.address !== 'string' || typeof a?.lotplan !== 'string' ||
        !Number.isFinite(a.latitude) || !Number.isFinite(a.longitude)) continue;
    const [x,y] = toMapPoint(a.longitude, a.latitude);
    found.set(a.address+'|'+a.lotplan,{address:a.address,lot:a.lotplan,x,y});
  }
  return [...found.values()];
}
export async function getMapNumbers(box: string, signal: AbortSignal) {
  const j = await query(0,{where:'unit_number IS NULL AND street_number IS NOT NULL',geometry:box,geometryType:'esriGeometryEnvelope',inSR:'3857',outSR:'3857',outFields:'street_number,address_pid',returnGeometry:'true',resultRecordCount:'200'},signal);
  return j.features.flatMap(({attributes:a,geometry:g}) => typeof a?.street_number==='string' &&
    /^[0-9A-Za-z– -]{1,12}$/.test(a.street_number) && Number.isFinite(g?.x) && Number.isFinite(g?.y) ?
    [{id:String(a.address_pid), number:a.street_number, x:g.x as number,y:g.y as number}] : []);
}

export type PropertyAddress = { label: string; street: string; suburb: string; lotId: string };
export function propertyAddressWhere(raw: string): string | null {
  const m=/^(\d{1,5}[A-Z]?(?:-\d{1,5}[A-Z]?)?) ([A-Z0-9][A-Z0-9 '\-]{1,44})$/.exec(raw.trim().toUpperCase().replace(/\./g,'').replace(/\s+/g,' '));
  if(!m) return null;
  const prefix=m[2].replace(/'/g,"''");
  return `UPPER(local_authority)='MOUNT ISA CITY' AND UPPER(street_number)='${m[1]}' AND UPPER(street_full) LIKE '${prefix}%' AND unit_number IS NULL`;
}
async function propertyAddresses(where: string, signal: AbortSignal): Promise<PropertyAddress[]> {
  const rows = await query(0,{where,outFields:'address,lotplan,locality,street_number,street_full',returnGeometry:'false',resultRecordCount:'12'},signal);
  const distinct = new Map<string,PropertyAddress>();
  for (const {attributes:a} of rows.features) {
    if (![a?.address,a?.street_number,a?.street_full,a?.locality,a?.lotplan].every(v=>typeof v==='string'&&v.trim()))continue;
    if (!/^[A-Z0-9]{2,20}$/i.test(a.lotplan)) continue;
    distinct.set(a.address+'|'+a.lotplan,{label:a.address,street:a.street_number+' '+a.street_full,suburb:a.locality.split(' (')[0],lotId:a.lotplan});
  }
  return [...distinct.values()];
}
export function predictPropertyAddresses(input:string,signal:AbortSignal){
  const where=propertyAddressWhere(input);
  return where ? propertyAddresses(where,signal) : Promise.resolve([]);
}
export function addressesOnProperty(lotId:string,signal:AbortSignal){
  return /^[A-Z0-9]{2,20}$/i.test(lotId) ? propertyAddresses(`lotplan='${lotId}' AND unit_number IS NULL`,signal) : Promise.resolve([]);
}
export async function getPropertyLot(lotId:string,signal:AbortSignal):Promise<Lot|undefined>{
  if(!/^[A-Z0-9]{2,20}$/i.test(lotId))return;
  const j=await query(120,{where:`lotplan='${lotId}' AND is_base='Yes' AND is_volumetric='No'`,outSR:'3857',outFields:'lotplan,statedarea,statedareaunit',returnGeometry:'true',resultRecordCount:'20'},signal);
  return j.exceededTransferLimit ? undefined : decodeLots(j.features).find(l=>l.id===lotId);
}
