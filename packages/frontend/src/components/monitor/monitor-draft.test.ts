import type { MonitorLimits } from "./monitor-api";
import {
  applyPatch,
  EMPTY_DRAFT,
  minMinutes,
  toBody,
  validateStep,
  type Draft,
} from "./monitor-draft";

const limits: MonitorLimits = {
  plan: { maxMonitors: 1, maxSourcesPerMonitor: 2, monitorsUsed: 0 },
  intervalFloorSeconds: { whatsapp: 360, other: 300 },
  quietHours: { startHour: 22, endHour: 7, timeZone: "America/Sao_Paulo" },
  maxSourceGroups: 3,
  maxScanUrls: 5,
  lockedOut: false,
};
const whatsapp = {
  id: "c1",
  platform: "WHATSAPP_ZAPI" as const,
  label: "Grupo",
  isActive: true,
  createdAt: "2026-12-01T00:00:00Z",
};
const draft = (patch: Partial<Draft>): Draft => ({ ...EMPTY_DRAFT, ...patch });

describe("monitor-draft", () => {
  it("exige origem https dentro do limite do plano", () => {
    expect(validateStep(0, draft({}), limits)?.message).toBe("noSource");
    // http de propósito: o passo tem de recusar.
    // eslint-disable-next-line sonarjs/no-clear-text-protocols
    expect(validateStep(0, draft({ pages: "http://a.com" }), limits)?.message).toBe("https");
    const three = "https://a.com https://b.com https://c.com";
    expect(validateStep(0, draft({ pages: three }), limits)?.message).toBe("tooManySources");
    expect(validateStep(0, draft({ pages: "https://a.com/ofertas" }), limits)).toBeNull();
  });

  it("usa o piso do servidor conforme o canal", () => {
    expect(minMinutes(limits, whatsapp)).toBe(6);
    expect(minMinutes(limits)).toBe(5);
    expect(validateStep(2, draft({ intervalMinutes: "5" }), limits, whatsapp)?.field).toBe(
      "interval"
    );
    expect(validateStep(2, draft({ intervalMinutes: "6" }), limits, whatsapp)).toBeNull();
  });

  it("não cria sem o aceite do risco", () => {
    expect(validateStep(3, draft({}), limits)?.field).toBe("risk");
    expect(validateStep(3, draft({ acceptedRisk: true }), limits)).toBeNull();
  });

  it("desfaz o aceite do risco quando origens ou destino mudam", () => {
    const accepted = draft({ acceptedRisk: true });
    expect(applyPatch(accepted, { destinationId: "c2" }).acceptedRisk).toBe(false);
    expect(applyPatch(accepted, { useGroups: true }).acceptedRisk).toBe(false);
    expect(applyPatch(accepted, { name: "x" }).acceptedRisk).toBe(true);
  });

  it("monta o corpo sem os grupos quando a opção está desligada", () => {
    const body = toBody(
      draft({
        name: " Ofertas ",
        pages: "https://a.com\n",
        groupIds: ["1@g.us"],
        keywords: "fone, ,tv",
        acceptedRisk: true,
      })
    );
    expect(body).toMatchObject({
      name: "Ofertas",
      intervalSeconds: 600,
      keywords: ["fone", "tv"],
      acceptedRisk: true,
      sources: [{ kind: "PAGE_SCAN", url: "https://a.com" }],
    });
  });
});
