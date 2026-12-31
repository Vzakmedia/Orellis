export const integrationCatalog = {
  checkr: { name: 'Checkr', mode: 'Account access', detail: 'Verify account access without creating candidates, ordering reports, or pulling screening results.' },
  gusto_sandbox: { name: 'Gusto', mode: 'Sandbox', detail: 'Save the OAuth client credentials, then authorize a sandbox company from Payroll.' },
  gusto_production: { name: 'Gusto', mode: 'Production', detail: 'Save the OAuth client credentials for an approved production app, then authorize the company from Payroll. This does not enable payroll submission.' },
  resend: { name: 'Resend', mode: 'Email delivery', detail: 'Connect the existing approved email workflows. Requires a key that can verify the orellis.org domain and send from it.' },
  stripe_test: { name: 'Stripe', mode: 'Test only', detail: 'Verify a test account. This does not enable payments or charges.' },
} as const;
export type IntegrationId = keyof typeof integrationCatalog;
export type IntegrationCredentials = { apiKey: string } | { clientId: string; clientSecret: string };

export function isIntegrationId(value: unknown): value is IntegrationId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(integrationCatalog,value);
}
export function parseIntegrationCredentials(provider: IntegrationId, value: unknown): IntegrationCredentials | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const token = (item: unknown, min: number, max: number) =>
    typeof item === 'string' && item.length >= min && item.length <= max && /^[A-Za-z0-9._~-]+$/.test(item) ? item : null;
  if (provider === 'gusto_sandbox' || provider === 'gusto_production') {
    if (Object.keys(input).length !== 2) return null;
    const clientId = token(input.clientId, 4, 256), clientSecret = token(input.clientSecret, 16, 1024);
    return clientId && clientSecret ? { clientId, clientSecret } : null;
  }
  if (Object.keys(input).length !== 1) return null;
  const apiKey = token(input.apiKey, 16, 1024);
  if (!apiKey || provider === 'stripe_test' && !apiKey.startsWith('sk_test_') || provider === 'resend' && !apiKey.startsWith('re_')) return null;
  return { apiKey };
}
