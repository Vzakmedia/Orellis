export const inquiryKinds=["HOME_CARE","FACILITY_STAFFING","CAREERS","ACCOUNT_HELP","OTHER"] as const;
export type InquiryKind=typeof inquiryKinds[number];
export type PublicInquiry={requestId:string;name:string;email:string;kind:InquiryKind;message:string;privacyAccepted:boolean;website:string};

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const email=/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,63}$/i;
export function parsePublicInquiry(value:unknown):PublicInquiry|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const input=value as Record<string,unknown>;
 if(Object.keys(input).some(key=>!["requestId","name","email","kind","message","privacyAccepted","website"].includes(key)))return null;
 const requestId=String(input.requestId||""),name=String(input.name||"").trim(),address=String(input.email||"").trim().toLowerCase();
 const kind=String(input.kind||"") as InquiryKind,message=String(input.message||"").trim(),website=String(input.website||"").trim();
 if(!uuid.test(requestId)||name.length<2||name.length>100||/[\r\n]/.test(name)||address.length>254||!email.test(address)
  ||!inquiryKinds.includes(kind)||message.length<20||message.length>1500||input.privacyAccepted!==true||website.length>200)return null;
 return {requestId,name,email:address,kind,message,privacyAccepted:true,website};
}
export function safeHeader(value:string){return value.replace(/[\r\n]+/g," ").trim();}
export function inquirySubject(kind:InquiryKind){return `Orellis website inquiry · ${kind.replaceAll("_"," ").toLowerCase()}`;}
