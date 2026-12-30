export type PublicAgencyContent = { channel: 'website' | 'mobile'; title: string; body: string; phone: string; email: string };
// Copy only the public RPC's allowlisted fields. Never render remote HTML.
export function parsePublicContent(value: unknown): PublicAgencyContent[] {
 if (!Array.isArray(value)) throw new Error('Invalid public content response.');
 return value.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object' && !Array.isArray(row))
  .filter(row => (row.channel === 'website' || row.channel === 'mobile') && typeof row.title === 'string' && typeof row.body === 'string')
  .map(row => ({ channel: row.channel as PublicAgencyContent['channel'], title: String(row.title).slice(0, 150), body: String(row.body).slice(0, 5000), phone: typeof row.phone === 'string' ? row.phone.slice(0, 254) : '', email: typeof row.email === 'string' ? row.email.slice(0, 254) : '' }));
}
export function publicEmail(value: string): string | null {
 const email = value.trim();
 return /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,63}$/i.test(email) && email.length <= 254 ? email : null;
}
