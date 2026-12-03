export function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatIstTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatExpiryMonth(isoDate: string): string {
  if (!isoDate || isoDate.length < 7) return isoDate;
  const [year, month] = isoDate.split('-');
  return `${month}/${year}`;
}

export function formatVerifiedAgo(hours: number): string {
  if (hours < 1) return 'just now';
  const rounded = Math.round(hours);
  return `${rounded}h ago`;
}

export function classificationLabel(cls: string): string {
  switch (cls) {
    case 'otc':
      return 'OTC / Counter check';
    case 'rx_required':
      return 'Offline Rx check';
    case 'strict_rx':
      return 'Strict Rx check at store';
    default:
      return 'Pharmacist check required';
  }
}

export function newOperationKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
