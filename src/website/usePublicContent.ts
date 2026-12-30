import { useCallback, useEffect, useRef, useState } from 'react';
import { projectId, publicAnonKey } from '../../utils/supabase/info';
import { parsePublicContent, type PublicAgencyContent } from './public-content';

// Anonymous public-only connection: no Auth session, care queries or service key.
export function usePublicContent() {
 const [content,setContent]=useState<PublicAgencyContent[]>([]);
 const [state,setState]=useState<'loading'|'ready'|'unavailable'>('loading');
 const [refreshing,setRefreshing]=useState(false);
 const [updatedAt,setUpdatedAt]=useState<number|null>(null);
 const active=useRef(false),request=useRef<AbortController|null>(null),version=useRef(0);
 const refresh=useCallback(async()=>{
  const current=++version.current;request.current?.abort();
  const controller=new AbortController();request.current=controller;setRefreshing(true);
  const timer=setTimeout(()=>controller.abort(),12000);
  try{
   const response=await fetch(`https://${projectId}.supabase.co/rest/v1/rpc/orellis_public_content`,{
    method:'POST',headers:{apikey:publicAnonKey,Authorization:`Bearer ${publicAnonKey}`,'Content-Type':'application/json'},body:'{}',signal:controller.signal,cache:'no-store',
   });
   if(!response.ok)throw new Error('Public content unavailable');
   const rows=parsePublicContent(await response.json());
   if(active.current&&current===version.current){setContent(rows);setState('ready');setUpdatedAt(Date.now());}
  }catch{if(active.current&&current===version.current){setContent([]);setState('unavailable');}}
  finally{clearTimeout(timer);if(active.current&&current===version.current)setRefreshing(false);}
 },[]);
 useEffect(()=>{
  active.current=true;void refresh();
  const reload=()=>{if(document.visibilityState==='visible')void refresh();};
  window.addEventListener('focus',reload);document.addEventListener('visibilitychange',reload);
  const timer=setInterval(reload,60000);
  return()=>{active.current=false;++version.current;request.current?.abort();clearInterval(timer);window.removeEventListener('focus',reload);document.removeEventListener('visibilitychange',reload);};
 },[refresh]);
 return {content,state,refresh,refreshing,updatedAt};
}
