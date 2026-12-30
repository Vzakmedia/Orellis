// Google browser keys are public by design; restrict this key by website and API.
// The private Routes/Places server key is never referenced by browser code.
type MapsWindow = Window & { google?: { maps: any }; __orellisMapsReady?:()=>void; gm_authFailure?:()=>void };
let pending:Promise<any>|undefined;
export function loadGoogleMaps():Promise<any>{
 const host=window as MapsWindow;
 if(host.google?.maps?.importLibrary)return Promise.resolve(host.google.maps);
 if(pending)return pending;
 const key=(import.meta as ImportMeta&{env:Record<string,string|undefined>}).env.VITE_GOOGLE_MAPS_API_KEY;
 if(!key)return Promise.reject(new Error('Google Maps is not configured for this published build. The statewide directory still works.'));
 pending=new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  const failed=()=>{clearTimeout(timer);script.remove();delete host.__orellisMapsReady;pending=undefined;reject(new Error('Google Maps could not load. Check your connection or contact Orellis.'));};
  const timer=setTimeout(failed,18000);
  host.__orellisMapsReady=()=>{clearTimeout(timer);delete host.__orellisMapsReady;if(host.google?.maps)resolve(host.google.maps);else failed();};
  host.gm_authFailure=()=>{failed();window.dispatchEvent(new Event('orellis-google-maps-error'));};
  script.src=`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=__orellisMapsReady&auth_referrer_policy=origin`;
  script.async=true;script.onerror=failed;script.dataset.orellisMaps='true';document.head.append(script);
 });
 return pending;
}
