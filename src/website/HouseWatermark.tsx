export function HouseWatermark({compact=false}:{compact?:boolean}){
 return <svg viewBox="0 0 560 420" fill="none" aria-hidden="true" focusable="false" className={`approach-house-watermark ${compact?'approach-house-small':'approach-house-large'}`}>
  <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
   <path d="M36 363h488M86 360V192l136-111 137 111v168M65 208 222 59l159 149M171 360V253h102v107M114 207h39v44h-39zM294 207h39v44h-39z"/>
   <path d="M359 361h116V156l-77-64-65 54M348 152l50-43 96 79M392 211h45v44h-45zM392 286h45v45h-45zM282 116V57h32v86"/>
   <path d="M20 387c139-28 211 23 341 0s140-13 179-8" strokeOpacity=".6"/>
  </g>
  <path className="approach-house-trace" d="M65 208 222 59l159 149M86 192v168h273V192M348 152l50-43 96 79" pathLength="1" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeDasharray=".13 .87"/>
  <g className="approach-house-window" fill="currentColor"><path d="M119 212h29v34h-29zM299 212h29v34h-29z"/></g>
  <g className="approach-house-window approach-house-window-later" fill="currentColor"><path d="M397 216h35v34h-35zM397 291h35v35h-35z"/></g>
  <path d="M222 157v37m-18-18h36" stroke="currentColor" strokeWidth="4" strokeLinecap="round"/>
 </svg>;
}
