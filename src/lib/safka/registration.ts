/**
 * Shared domain logic for the Safka order registration lock.
 *
 * States (derived from orders.safka_* columns):
 *   - unregistered : not confirmed yet, no active claim
 *   - registering  : not confirmed yet, active claim (another admin or me)
 *   - editing      : registered, active claim (edit mode)
 *   - registered   : confirmed (with or without a Safka serial), no claim
 *
 * The Safka serial number is OPTIONAL — "تم التسجيل" is stored via
 * safka_registered_at even when no serial was entered.
 *
 * Expired claims are ignored automatically so an abandoned tab never
 * blocks the order forever.
 */

export type OrderRegistrationPhase =
  | "unregistered"
  | "registering"
  | "editing"
  | "registered";

export type OrderRegistrationClaim = {
  email: string | null;
  startedAt: string | null;
  expiresAt: string;
  isMine: boolean;
};

export type OrderRegistrationRecord = {
  serialNumber: string | null;
  byEmail: string | null;
  at: string | null;
};

export type OrderRegistrationState = {
  orderId: string;
  phase: OrderRegistrationPhase;
  serialNumber: string | null;
  claim: OrderRegistrationClaim | null;
  registered: OrderRegistrationRecord | null;
};

export type OrderRegistrationFields = {
  id: string;
  safka_serial_number: string | null;
  safka_claim_user_id: string | null;
  safka_claim_user_email: string | null;
  safka_claim_started_at: string | null;
  safka_claim_expires_at: string | null;
  safka_registered_by_email: string | null;
  safka_registered_at: string | null;
};

export const ORDER_REGISTRATION_PHASE_LABELS: Record<
  OrderRegistrationPhase,
  string
> = {
  unregistered: "لم يتم التسجيل",
  registering: "جاري التسجيل",
  editing: "جاري تعديل الربط",
  registered: "تم التسجيل",
};

function cleanString(value: string | null | undefined): string | null {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed.length > 0 ? trimmed : null;
}

export function buildOrderRegistrationState(
  fields: OrderRegistrationFields,
  currentUserId: string | null,
  nowMs: number = Date.now()
): OrderRegistrationState {
  const serialNumber = cleanString(fields.safka_serial_number);
  const expiresAt = cleanString(fields.safka_claim_expires_at);
  const expiresMs = expiresAt ? Date.parse(expiresAt) : Number.NaN;
  const hasActiveClaim = Boolean(
    cleanString(fields.safka_claim_user_id) &&
      Number.isFinite(expiresMs) &&
      expiresMs > nowMs
  );

  const claim: OrderRegistrationClaim | null =
    hasActiveClaim && expiresAt
      ? {
          email: cleanString(fields.safka_claim_user_email),
          startedAt: cleanString(fields.safka_claim_started_at),
          expiresAt,
          isMine: Boolean(
            currentUserId &&
              cleanString(fields.safka_claim_user_id) === currentUserId
          ),
        }
      : null;

  const registeredAt = cleanString(fields.safka_registered_at);
  const isRegistered = Boolean(serialNumber || registeredAt);

  const phase: OrderRegistrationPhase = claim
    ? isRegistered
      ? "editing"
      : "registering"
    : isRegistered
      ? "registered"
      : "unregistered";

  return {
    orderId: fields.id,
    phase,
    serialNumber,
    claim,
    registered: isRegistered
      ? {
          serialNumber,
          byEmail: cleanString(fields.safka_registered_by_email),
          at: registeredAt,
        }
      : null,
  };
}
