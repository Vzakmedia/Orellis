export const twilioSid = {
 account: /^AC[0-9a-f]{32}$/i,
 key: /^SK[0-9a-f]{32}$/i,
 service: /^MG[0-9a-f]{32}$/i,
 message: /^SM[0-9a-f]{32}$/i,
};

export function e164(value: unknown): string | null {
 if(typeof value!=="string")return null;
 const phone=value.trim();
 return /^\+[1-9]\d{7,14}$/.test(phone)?phone:null;
}

export function twilioError(code: unknown): string {
 switch(Number(code)){
  case 21608:return "This Twilio trial account can send only to a recipient verified in the Twilio console.";
  case 21211:return "Twilio rejected the recipient number. Use full E.164 format, such as +13015550148.";
  case 21408:return "Twilio geographic permissions do not allow this destination.";
  case 21610:return "This recipient has opted out of messages. Do not retry unless they opt in through the approved process.";
  case 21606:return "The Messaging Service does not have a sender that can reach this destination.";
  default:return "Twilio rejected the request. Review the Twilio message logs, trial restrictions, sender registration, and Messaging Service configuration.";
 }
}

export const testMessage="Orellis Twilio connection test. No reply is monitored. For emergencies, call 911.";
