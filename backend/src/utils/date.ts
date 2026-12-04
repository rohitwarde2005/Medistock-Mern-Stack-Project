export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function normalizeExpiryDate(expiryDate: string): string {
  const trimmed = expiryDate.trim();
  return trimmed.length === 7 ? `${trimmed}-28` : trimmed;
}

export function isBatchExpired(expiryDate: string): boolean {
  return expiryDate <= todayIsoDate();
}

export function daysUntil(dateStr: string): number {
  const target = new Date(`${dateStr}T00:00:00Z`).getTime();
  return Math.ceil((target - Date.now()) / (24 * 3600 * 1000));
}

export function hoursSince(isoStr: string): number {
  const ms = Date.now() - new Date(isoStr).getTime();
  return Math.max(0, Math.round((ms / 3600000) * 10) / 10);
}

export function computeIsOpenNow(hours?: string): boolean {
  if (!hours || hours.toLowerCase().includes('unknown')) return false;
  return true;
}
