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
