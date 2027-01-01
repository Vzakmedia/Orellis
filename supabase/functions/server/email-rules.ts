export const inquiryKinds=["HOME_CARE","FACILITY_STAFFING","CAREERS","ACCOUNT_HELP","OTHER"] as const;
export type InquiryKind=typeof inquiryKinds[number];
export const inquiryPathways=["general","home-care","facility-staffing","careers"] as const;
export type InquiryPathway=typeof inquiryPathways[number];
export type PublicInquiry={requestId:string;name:string;email:string;kind:InquiryKind;message:string;privacyAccepted:boolean;website:string;pathway?:InquiryPathway};

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const email=/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,63}$/i;
export function parsePublicInquiry(value:unknown):PublicInquiry|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const input=value as Record<string,unknown>;
 if(Object.keys(input).some(key=>!["requestId","name","email","kind","message","privacyAccepted","website","pathway"].includes(key)))return null;
 const pathway=input.pathway as InquiryPathway|undefined;
 if(pathway!==undefined&&!inquiryPathways.includes(pathway))return null;
 const requestId=String(input.requestId||""),name=String(input.name||"").trim(),address=String(input.email||"").trim().toLowerCase();
 const kind=String(input.kind||"") as InquiryKind,message=String(input.message||"").trim(),website=String(input.website||"").trim();
 const nameLength=Array.from(name).length,messageLength=Array.from(message).length;
 if(!uuid.test(requestId)||nameLength<2||nameLength>100||/[\r\n\0]/.test(name)||address.length>254||!email.test(address)
  ||!inquiryKinds.includes(kind)||messageLength<20||messageLength>1500||message.includes("\0")||input.privacyAccepted!==true||website.length>200)return null;
 return {requestId,name,email:address,kind,message,privacyAccepted:true,website,...(pathway?{pathway}:{})};
}
export function safeHeader(value:string){return value.replace(/[\r\n]+/g," ").trim();}
export function parseInquiryReply(value:unknown){
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const input=value as Record<string,unknown>;
 if(Object.keys(input).some(key=>!["inquiryId","replyId","message"].includes(key)))return null;
 const {inquiryId,replyId,message}=input;
 if(typeof inquiryId!=="string"||typeof replyId!=="string"||!uuid.test(inquiryId)||!uuid.test(replyId)
  ||inquiryId.toLowerCase()===replyId.toLowerCase()||typeof message!=="string"||message.includes("\0"))return null;
 const text=message.trim();
 if(text.length<20||text.length>2000||Array.from(text).length<20)return null;
 return {inquiryId,replyId,message:text};
}
export function inquirySubject(kind:InquiryKind){return `Orellis website inquiry · ${kind.replaceAll("_"," ").toLowerCase()}`;}

const replyOrganization="Orellis Care Partners";
const replyEmail="admin@orellis.org";
const replyWebsite="https://www.orellis.org";
const replyLogo=`${replyWebsite}/images/orellis-document-logo.png`;
const htmlEntities:Record<string,string>={"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"};

export function signedInquiryReply(message:string){
 const body=message.replace(/\r\n?/g,"\n");
 const escaped=body.replace(/[&<>"']/g,character=>htmlEntities[character]).replace(/\n/g,"<br>");
 return {
  text:`${body}\n\n-- \n${replyOrganization}\n${replyEmail}\n${replyWebsite}`,
  html:`<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body>
<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#0a2240">
<p style="margin:0 0 24px">${escaped}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:2px solid #946e14;padding-top:14px;font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#0a2240">
<img src="${replyLogo}" alt="${replyOrganization} logo" width="160" height="76" style="display:block;width:160px;height:76px;margin-bottom:10px">
<strong>${replyOrganization}</strong><br>
<a href="mailto:${replyEmail}" style="color:#0a2240">${replyEmail}</a><br>
<a href="${replyWebsite}" style="color:#0a2240">www.orellis.org</a>
</td></tr></table></div></body></html>`,
 };
}
