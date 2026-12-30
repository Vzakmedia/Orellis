// Only North American public agency numbers; never accept arbitrary URI schemes.
export function dispatchPhone(value: unknown): string | null {
 if(typeof value!=='string'||!/^\+?[\d\s().-]+$/.test(value.trim()))return null;
 const digits=value.replace(/\D/g,'');
 const national=digits.length===11&&digits[0]==='1'?digits.slice(1):digits;
 return /^[2-9]\d{2}[2-9]\d{6}$/.test(national)?`+1${national}`:null;
}
