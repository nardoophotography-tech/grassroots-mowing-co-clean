const catalog = {
  small: {name:'Small Residential Lawn', description:'For blocks up to 100 m².',quoteOnly:false},
  medium: {name:'Medium Residential Lawn', description:'For blocks over 100 m² to 250 m².',quoteOnly:false},
  large: {name:'Large Residential Lawn', description:'For blocks over 250 m² to 500 m².',quoteOnly:false},
  acreage: {name:'Acreage Mowing', description:'Over 500 m², rural blocks or work needing a ride-on mower. Quote first.',quoteOnly:true},
  garden: {name:'Yard and Garden Maintenance', description:'Mowing plus other garden work. We quote for the work you need.',quoteOnly:true},
  custom: {name:'Custom Property Maintenance', description:'Heavy overgrowth, clean-ups, commercial work or non-standard jobs.',quoteOnly:true},
} as const;
const ids:Record<string,keyof typeof catalog> = {
  town_block:'small',residential_standard:'medium',standard_yard:'medium',
  premium_estate:'large',corner_block:'large',corner_blocks:'large',
  acreage:'acreage',large_lot_acreage:'acreage',
  ultimate:'garden',ultimate_property_gold:'garden',custom:'custom',custom_quote:'custom',
};
export function mowingService(id:string, defaultName?:string, defaultDescription?:string) {
  const key = Object.hasOwn(ids,id) ? ids[id] : undefined;
  return key ? catalog[key] : {name:defaultName||id.replace(/_/g,' '),description:defaultDescription||'',quoteOnly:false};
}
