import { useEffect, useState } from 'react';
import { projectId, publicAnonKey } from '../../utils/supabase/info';
import { parsePublicCms, type PublicCmsPayload } from './public-cms';

const empty:PublicCmsPayload={documents:{},media:[]};
export function usePublicCms(){
 const [payload,setPayload]=useState<PublicCmsPayload>(empty);
 useEffect(()=>{
  const controller=new AbortController();
  void fetch(`https://${projectId}.supabase.co/rest/v1/rpc/orellis_public_cms`,{method:'POST',headers:{apikey:publicAnonKey,Authorization:`Bearer ${publicAnonKey}`,'Content-Type':'application/json'},body:'{}',signal:controller.signal,cache:'no-store'})
   .then(response=>{if(!response.ok)throw new Error('CMS unavailable');return response.json();})
   .then(value=>setPayload(parsePublicCms(value))).catch(()=>{if(!controller.signal.aborted)setPayload(empty);});
  return()=>controller.abort();
 },[]);
 return payload;
}
