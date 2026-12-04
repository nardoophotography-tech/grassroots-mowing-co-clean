export type PhoneViewport = {
  layoutWidth: number;
  screenWidth: number;
  visualWidth: number;
  visualScale: number;
  touch: boolean;
  requested: boolean;
  portrait: boolean;
};

export function phoneViewZoom({layoutWidth,screenWidth,visualWidth,visualScale,touch,requested,portrait}:PhoneViewport) {
  if (!touch || (!portrait && !requested) || !Number.isFinite(layoutWidth)) return 1;
  // visual width times scale is the unzoomed device width even in wide-page mode.
  const widths=[screenWidth,visualWidth*visualScale].filter(x=>x>=280&&x<=600);
  const width=widths.length?Math.min(...widths):requested?393:0;
  const ratio=width?layoutWidth/width:1;
  return ratio>=1.35 && ratio<=3.9 ? ratio : 1;
}

export function installPhoneView() {
  const doc=document.documentElement;
  const requestedAtEntry=new URLSearchParams(window.location.search).get('view')==='phone';
  const refresh=()=>{
    const vv=window.visualViewport;
    const zoom=phoneViewZoom({
      layoutWidth:window.innerWidth,
      screenWidth:window.screen.width,
      visualWidth:vv?.width??window.innerWidth,
      visualScale:vv?.scale??1,
      touch:navigator.maxTouchPoints>0 || window.matchMedia('(pointer: coarse)').matches,
      portrait:window.screen.height>=window.screen.width,
      requested:requestedAtEntry || new URLSearchParams(window.location.search).get('view')==='phone',
    });
    doc.toggleAttribute('data-grass-phone-fit',zoom!==1);
    if(zoom!==1) doc.style.setProperty('--grass-phone-fit',String(zoom));
    else doc.style.removeProperty('--grass-phone-fit');
  };
  refresh();
  window.addEventListener('resize',refresh,{passive:true});
  window.addEventListener('pageshow',refresh);
  window.visualViewport?.addEventListener('resize',refresh,{passive:true});
}
