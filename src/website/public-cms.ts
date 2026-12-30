import { isCmsDocumentKey, parseCmsDocument, type CmsDocument, type CmsDocumentKey, type CmsMedia } from '../content-cms';
import { projectId } from '../../utils/supabase/info';

export type PublicCmsPayload = { documents: Partial<Record<CmsDocumentKey,CmsDocument>>; media: CmsMedia[] };
export function parsePublicCms(value: unknown): PublicCmsPayload {
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid public CMS response.');
 const input=value as {documents?:unknown;media?:unknown};
 const documents:Partial<Record<CmsDocumentKey,CmsDocument>>={};
 if(Array.isArray(input.documents))for(const row of input.documents){
  if(!row||typeof row!=='object'||Array.isArray(row))continue;
  const record=row as Record<string,unknown>;
  if(isCmsDocumentKey(record.document_key))documents[record.document_key]=parseCmsDocument(record.document_key,record.content);
 }
 const media=Array.isArray(input.media)?input.media.flatMap(row=>{
  if(!row||typeof row!=='object'||Array.isArray(row))return [];
  const item=row as Record<string,unknown>;
  if(typeof item.id!=='string'||typeof item.path!=='string'||!/^editorial\/[a-f0-9-]+\.(?:jpe?g|png|webp)$/i.test(item.path)||typeof item.alt!=='string')return [];
  return [{id:item.id,path:item.path,alt:item.alt.slice(0,300)}];
 }):[];
 return {documents,media};
}
export function cmsMediaSource(payload:PublicCmsPayload,id:string|undefined,fallback:string):string {
 const item=payload.media.find(media=>media.id===id);
 return item?`https://${projectId}.supabase.co/storage/v1/object/public/orellis-cms-media/${item.path}`:fallback;
}
