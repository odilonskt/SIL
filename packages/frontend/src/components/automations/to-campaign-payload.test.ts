import { toCampaignPayload } from "./to-campaign-payload";
import type { WizardFormData } from "./wizard-schema";

const BASE: WizardFormData = {
  connectionId: "conn-1",
  productIds: ["prod-1", "prod-2"],
  templateId: "tpl-1",
  name: "Automação",
  intervalMinutes: "15",
  approvalMode: "SEMI_AUTOMATIC",
  minPrice: "",
  maxPrice: "",
  minDiscountPercent: "",
  minRating: "",
};

describe("toCampaignPayload", () => {
  it("converte o intervalo em número e deixa vazios os filtros não preenchidos", () => {
    const payload = toCampaignPayload(BASE);

    expect(payload.intervalMinutes).toBe(15);
    expect(payload.minPrice).toBeUndefined();
    expect(payload.maxPrice).toBeUndefined();
    expect(payload.minDiscountPercent).toBeUndefined();
    expect(payload.minRating).toBeUndefined();
    expect(payload).toMatchObject({
      name: "Automação",
      connectionId: "conn-1",
      templateId: "tpl-1",
      productIds: ["prod-1", "prod-2"],
      approvalMode: "SEMI_AUTOMATIC",
    });
  });

  it("converte os filtros preenchidos em número", () => {
    expect(
      toCampaignPayload({
        ...BASE,
        minPrice: "10.5",
        maxPrice: "99",
        minDiscountPercent: "20",
        minRating: "4.5",
      })
    ).toMatchObject({ minPrice: 10.5, maxPrice: 99, minDiscountPercent: 20, minRating: 4.5 });
  });

  it("trata filtro ausente (undefined) como não preenchido", () => {
    const withoutMinPrice: Partial<WizardFormData> = { ...BASE };
    delete withoutMinPrice.minPrice;

    expect(toCampaignPayload(withoutMinPrice as WizardFormData).minPrice).toBeUndefined();
  });

  it('trata "0" como preenchido e ainda envia o número 0', () => {
    // "0" é string não vazia, logo truthy: o código atual envia 0.
    expect(toCampaignPayload({ ...BASE, minPrice: "0" }).minPrice).toBe(0);
  });
});
