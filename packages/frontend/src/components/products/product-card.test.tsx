import { render, type RenderResult } from "@testing-library/react";

import { ProductCard } from "./product-card";
import type { Product } from "./types";

const PRODUCT: Product = {
  id: "p1",
  name: "Fone sem fio",
  description: "Descrição do produto",
  categoryId: "c1",
  category: { id: "c1", name: "Eletrônicos" },
  status: "APPROVED",
  price: 19900,
  originalPrice: null,
  imageUrl: "https://cdn.example.com/fone.jpg",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  _count: { feedbacks: 0, views: 0 },
};

const renderCard = (overrides: Partial<Product> = {}): RenderResult =>
  render(
    <ProductCard
      product={{ ...PRODUCT, ...overrides }}
      isAdmin={false}
      onEdit={jest.fn()}
      onStatusChange={jest.fn()}
      onDelete={jest.fn()}
    />
  );

describe("ProductCard: imagem", () => {
  it("carrega só perto da tela e decodifica fora da thread principal (lista longa)", () => {
    const { container } = renderCard();
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute("src", "https://cdn.example.com/fone.jpg");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).toHaveAttribute("decoding", "async");
  });

  it("mantém o referrer fechado para o host do marketplace", () => {
    const { container } = renderCard();
    expect(container.querySelector("img")).toHaveAttribute("referrerpolicy", "no-referrer");
  });

  it.each([
    ["sem imagem", null],
    ["http (não https)", "http://cdn.example.com/fone.jpg"],
    ["esquema perigoso", "javascript:alert(1)"],
  ])("não renderiza <img> para URL %s", (_label, imageUrl) => {
    const { container } = renderCard({ imageUrl });
    expect(container.querySelector("img")).toBeNull();
  });
});
