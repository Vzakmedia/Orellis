const encoder=new TextEncoder();
function bytes(value:string){return Uint8Array.from(atob(value),character=>character.charCodeAt(0));}
function safeEqual(left:string,right:string){
 const a=encoder.encode(left),b=encoder.encode(right);let mismatch=a.length^b.length;
 for(let index=0;index<Math.max(a.length,b.length);index++)mismatch|=(a[index]||0)^(b[index]||0);
 return mismatch===0;
}
export function keyword(value:unknown):"STOP"|"HELP"|"START"|"OTHER"{
 const word=typeof value==="string"?value.trim().toUpperCase():"";
 if(["STOP","STOPALL","UNSUBSCRIBE","CANCEL","END","QUIT"].includes(word))return "STOP";
 if(["HELP","INFO"].includes(word))return "HELP";
 if(["START","UNSTOP","YES"].includes(word))return "START";
 return "OTHER";
}
export function publicWebhookUrl(base:string,path:string){
 return `${base.replace(/\/$/,"")}/functions/v1/make-server-34b2ba1e/twilio/${path}`;
}
export async function validTwilioSignature(url:string,parameters:URLSearchParams,signature:string,token:string){
 if(!signature||token.length<16)return false;
 let value=url;
 for(const [key,item]of [...parameters.entries()].sort(([a],[b])=>a.localeCompare(b)))value+=key+item;
 const cryptoKey=await crypto.subtle.importKey("raw",encoder.encode(token),{name:"HMAC",hash:"SHA-1"},false,["sign"]);
 const digest=await crypto.subtle.sign("HMAC",cryptoKey,encoder.encode(value));
 const expected=btoa(String.fromCharCode(...new Uint8Array(digest)));
 return safeEqual(expected,signature);
}
export function twiml(message:string){
 const escaped=message.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
 return `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escaped}</Message></Response>`;
}
