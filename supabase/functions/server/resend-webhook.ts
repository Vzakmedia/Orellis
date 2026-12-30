const encoder=new TextEncoder();

function decodeSecret(secret:string){
 const encoded=secret.startsWith("whsec_")?secret.slice(6):secret;
 try{return Uint8Array.from(atob(encoded),character=>character.charCodeAt(0));}catch{return new Uint8Array();}
}
function secureEqual(left:Uint8Array,right:Uint8Array){
 if(left.length!==right.length)return false;
 let difference=0;for(let index=0;index<left.length;index++)difference|=left[index]^right[index];
 return difference===0;
}
export async function validResendSignature(raw:string,id:string,timestamp:string,signature:string,secret:string,now=Date.now()){
 if(!/^msg_[A-Za-z0-9_-]{6,200}$/.test(id)||!/^\d{10}$/.test(timestamp)||Math.abs(now-Number(timestamp)*1000)>5*60*1000)return false;
 const key=decodeSecret(secret);if(key.length<16)return false;
 const cryptoKey=await crypto.subtle.importKey("raw",key,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const expected=new Uint8Array(await crypto.subtle.sign("HMAC",cryptoKey,encoder.encode(`${id}.${timestamp}.${raw}`)));
 for(const candidate of signature.split(/\s+/)){
  const [version,value]=candidate.split(",",2);if(version!=="v1"||!value)continue;
  try{if(secureEqual(expected,Uint8Array.from(atob(value),character=>character.charCodeAt(0))))return true;}catch{/* Invalid signature encoding. */}
 }
 return false;
}

export const resendEventTypes=new Set(["email.sent","email.delivered","email.delivery_delayed","email.bounced","email.complained","email.received"]);
