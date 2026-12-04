export const SESSION_COOKIE_NAME = 'medistock_sid';

export const STALE_LISTING_HOURS = 24;
export const EXPIRY_ALERT_DAYS = 30;
export const FORECAST_MIN_OBSERVED_DAYS = 14;
export const FORECAST_MAX_HISTORY_DAYS = 28;
export const FORECAST_HORIZON_DAYS = 7;

export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCKOUT_MS = 60_000;
export const RECOVERY_TOKEN_TTL_MS = 30 * 60 * 1000;

export const STORE_ROLES = ['store_owner', 'store_employee', 'pharmacist'] as const;
export const ALL_USER_ROLES = [
  'patient',
  'store_owner',
  'store_employee',
  'pharmacist',
  'wholesaler',
  'admin',
] as const;

export const PO_FINAL_STATUSES = ['received', 'cancelled', 'rejected'] as const;
export const PO_PRE_DISPATCH_STATUSES = ['draft', 'submitted', 'revised', 'accepted'] as const;
