"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

import api from "@/lib/api";

import type { ContentTemplate, ProductOption, SocialConnection } from "./types";

interface WizardOptions {
  connections: SocialConnection[];
  setConnections: Dispatch<SetStateAction<SocialConnection[]>>;
  templates: ContentTemplate[];
  setTemplates: Dispatch<SetStateAction<ContentTemplate[]>>;
  products: ProductOption[];
}

/** Ao abrir o assistente, carrega conexões, templates e produtos (falhas ficam em silêncio). */
export function useWizardOptions(open: boolean): WizardOptions {
  const [connections, setConnections] = useState<SocialConnection[]>([]);
  const [templates, setTemplates] = useState<ContentTemplate[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);

  useEffect(() => {
    if (!open) {
      return;
    }
    // TikTok Shop não posta mensagem em canal (só gera link de produto via
    // OAuth de criador — ver TikTokShopPanel), então nunca deveria ser
    // selecionável aqui: uma campanha usando essa conexão sempre falharia.
    api
      .get<SocialConnection[]>("/automation/connections")
      .then((r) => setConnections(r.data.filter((c) => c.platform !== "TIKTOK_SHOP")))
      .catch(() => {});
    api
      .get<ContentTemplate[]>("/content-templates")
      .then((r) => setTemplates(r.data))
      .catch(() => {});
    api
      .get<{ products: ProductOption[] }>("/products", { params: { limit: 100 } })
      .then((r) => setProducts(r.data.products))
      .catch(() => {});
  }, [open]);

  return { connections, setConnections, templates, setTemplates, products };
}
