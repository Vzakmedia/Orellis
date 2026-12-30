export type PayrollRow = {
  shift_id: string; staff_id: string; staff_name: string; service_date: string; role: string;
  clock_in_utc: string; clock_out_utc: string; unpaid_meal_minutes: number;
  paid_seconds: number; payable_hours: number; reference_hourly_pay_rate_usd: number;
  approved_at: string; approved_by: string; version?: string;
};
export type PayrollExport = { id: string; created_at: string; rows: PayrollRow[] };

export function csvCell(value: unknown): string {
  const text = String(value ?? '');
  // Protect spreadsheets even when a formula is preceded by whitespace/control characters.
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function payrollCsv(batch: PayrollExport): string {
  if (!batch.id || !batch.created_at || !Array.isArray(batch.rows) || !batch.rows.length) throw new Error('Export snapshot is empty or invalid.');
  const seen = new Set<string>();
  const keys = ['shift_id','staff_id','staff_name','service_date','role','clock_in_utc','clock_out_utc',
    'unpaid_meal_minutes','paid_seconds','payable_hours','reference_hourly_pay_rate_usd','approved_at','approved_by'] as const;
  const rows = batch.rows.map(row => {
    if (!row.shift_id || seen.has(row.shift_id) || !row.staff_id || !row.approved_at || !row.approved_by ||
      !Number.isFinite(Number(row.paid_seconds)) || Number(row.paid_seconds) <= 0 ||
      !Number.isFinite(Number(row.payable_hours)) || Number(row.payable_hours) <= 0 ||
      !Number.isFinite(Number(row.reference_hourly_pay_rate_usd)) || Number(row.reference_hourly_pay_rate_usd) <= 0) {
      throw new Error('Export contains duplicate or invalid approved hours.');
    }
    seen.add(row.shift_id);
    return [batch.id, batch.created_at, ...keys.map(key => key === 'payable_hours' ? Number(row[key]).toFixed(6) : key === 'reference_hourly_pay_rate_usd' ? Number(row[key]).toFixed(2) : row[key])];
  });
  return '\uFEFF' + [['export_id','export_created_at',...keys],...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
