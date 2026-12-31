export const facilityPostingLimits = { rangeDays: 31, staffPerDay: 20, openings: 100 } as const;

const dayMs = 86_400_000;
function parseDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
}

export function shiftDateRange(from: string, to: string): string[] {
  const start = parseDay(from);
  const days = (parseDay(to) - start) / dayMs + 1;
  if (!Number.isInteger(days) || days < 1 || days > facilityPostingLimits.rangeDays) return [];
  return Array.from({ length: days }, (_, i) => new Date(start + i * dayMs).toISOString().slice(0, 10));
}

export function lastFacilityShiftDay(from: string) {
  const start = parseDay(from);
  return Number.isFinite(start) ? new Date(start + (facilityPostingLimits.rangeDays - 1) * dayMs).toISOString().slice(0, 10) : undefined;
}

export function includedFacilityShiftDays(days: readonly string[], skipped: readonly string[]) {
  const excluded = new Set(skipped);
  return days.filter(day => !excluded.has(day));
}

export function facilityOpeningCount(dates: readonly string[], staffPerDay: number) {
  if (!Number.isInteger(staffPerDay) || staffPerDay < 1 || staffPerDay > facilityPostingLimits.staffPerDay) return 0;
  return new Set(dates).size * staffPerDay;
}
