import { useEffect } from 'react';

export function useMarketingMetadata(title: string, description: string, path?: '/' | '/website/about' | '/website/facilities' | '/website/careers' | '/website/home-care') {
 useEffect(() => {
  const previousTitle = document.title;
  const existing = document.head.querySelector<HTMLMetaElement>('meta[name="description"]');
  const meta = existing ?? document.createElement('meta');
  const previousDescription = meta.getAttribute('content');
  document.title = title;
  meta.name = 'description';
  meta.content = description;
  if (!existing) document.head.append(meta);
  const restore: (()=>void)[]=[];
  if(path){
   const url=`https://www.orellis.org${path}`;
   const update=(tag:'meta'|'link',key:string,value:string,attribute:string,content:string)=>{
    const current=document.head.querySelector(`${tag}[${key}="${value}"]`);
    const element=current??document.createElement(tag);
    const previous=element.getAttribute(attribute);
    element.setAttribute(key,value);
    element.setAttribute(attribute,content);
    if(!current)document.head.append(element);
    restore.push(()=>{if(!current)element.remove();else if(previous===null)element.removeAttribute(attribute);else element.setAttribute(attribute,previous);});
   };
   update('link','rel','canonical','href',url);
   update('meta','property','og:type','content','website');
   update('meta','property','og:title','content',title);
   update('meta','property','og:description','content',description);
   update('meta','property','og:url','content',url);
   const socialPhoto=path==='/website/about'?'orellis-hero.webp':path==='/website/careers'?'orellis-careers-hallway.webp':path==='/website/home-care'?'orellis-home-care-hero.webp':path==='/website/facilities'?'orellis-facility-partnerships.webp':'orellis-homepage-team.webp';
   update('meta','property','og:image','content',`https://www.orellis.org/images/website/${socialPhoto}`);
  }
  return () => {
   restore.forEach(reset=>reset());
   document.title = previousTitle;
   if (!existing) meta.remove();
   else if (previousDescription === null) meta.removeAttribute('content');
   else meta.content = previousDescription;
  };
 }, [title, description, path]);
}
