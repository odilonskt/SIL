"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { useCallback, useEffect, useState } from "react";
import type { SocialConnection } from "./types";

interface TikTokProduct {
  id: string;
  name: string;
  imageUrl?: string;
  commissionRate?: number;
}

interface TikTokShopPanelProps {
  connection: SocialConnection;
}

export function TikTokShopPanel({ connection }: TikTokShopPanelProps) {
  const [products, setProducts] = useState<TikTokProduct[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [linkByProduct, setLinkByProduct] = useState<Record<string, string>>({});
  const [generatingId, setGeneratingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await api.get<TikTokProduct[]>(
        `/automation/tiktok/connections/${connection.id}/products`,
      );
      setProducts(response.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao buscar produtos elegíveis do TikTok Shop"));
    } finally {
      setIsLoading(false);
    }
  }, [connection.id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleGenerateLink = async (productId: string) => {
    setGeneratingId(productId);
    setError("");
    try {
      const response = await api.post<{ link: string }>(
        `/automation/tiktok/connections/${connection.id}/products/${productId}/link`,
      );
      setLinkByProduct((prev) => ({ ...prev, [productId]: response.data.link }));
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao gerar o link de promoção"));
    } finally {
      setGeneratingId(null);
    }
  };

  return (
    <Card className="mt-4 border-dashed">
      <CardHeader>
        <CardTitle className="text-base">
          Produtos elegíveis — {connection.label}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Só aparecem produtos que os próprios vendedores já liberaram pro programa de
          afiliados de criador do TikTok Shop.
        </p>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {isLoading ? (
          <div className="h-16 animate-pulse rounded-lg bg-muted" />
        ) : products.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhum produto elegível encontrado no momento.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {products.map((product) => (
              <li key={product.id} className="flex flex-col gap-2 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{product.name}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={generatingId === product.id}
                    onClick={() => handleGenerateLink(product.id)}
                  >
                    {generatingId === product.id ? "Gerando..." : "Gerar link"}
                  </Button>
                </div>
                {linkByProduct[product.id] && (
                  <code className="break-all rounded bg-muted px-2 py-1 text-xs">
                    {linkByProduct[product.id]}
                  </code>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
