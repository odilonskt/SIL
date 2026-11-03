// Filtro único de "cupom vendável agora": ACTIVE e startsAt <= now < expiresAt.
export function activeCouponWhere(now: Date) {
  return { status: 'ACTIVE' as const, startsAt: { lte: now }, expiresAt: { gt: now } };
}
