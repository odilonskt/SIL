// Filtro único de "cupom vendável agora": ACTIVE, dentro da validade e, se importado, ainda presente no provedor e
// com o provedor liberado para clientes.
export function activeCouponWhere(now: Date) {
  return {
    status: 'ACTIVE' as const,
    startsAt: { lte: now },
    expiresAt: { gt: now },
    removedAt: null,
    OR: [{ providerId: null }, { provider: { enabled: true, publishToClients: true } }],
  };
}
