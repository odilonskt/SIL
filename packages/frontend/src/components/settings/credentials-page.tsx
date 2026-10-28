"use client";

import { useCallback, useEffect, useState } from "react";

import Link from "next/link";

import { MarketplaceTagsCard } from "@/components/affiliate-links/marketplace-tags-card";
import type { MarketplaceTag } from "@/components/affiliate-links/types";
import { useAuth } from "@/components/auth/auth-provider";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { LoadError } from "@/components/ui/load-error";
import api from "@/lib/api";

import { ApiKeysSection } from "./api-keys-section";

export function CredentialsPage() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const [tags, setTags] = useState<MarketplaceTag[]>([]);
  const [tagsError, setTagsError] = useState(false);

  const loadTags = useCallback(async () => {
    try {
      const response = await api.get<MarketplaceTag[]>("/marketplace-tags");
      setTags(response.data);
      setTagsError(false);
    } catch {
      setTagsError(true);
    }
  }, []);

  useEffect(() => {
    if (user) {
      void loadTags();
    }
  }, [user, loadTags]);

  if (isAuthLoading) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="h-64 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <p className="text-muted-foreground">
          Você precisa estar logado para ver suas credenciais.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href="/settings">Configurações</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Credenciais</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <h1 className="mt-4 text-3xl font-semibold tracking-tight">Credenciais</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Suas chaves de API e IDs de afiliado por marketplace — visíveis e gerenciáveis só por você
      </p>

      <div className="mt-6 space-y-6">
        <ApiKeysSection />
        {tagsError ? (
          <LoadError
            message="Não foi possível carregar suas tags de afiliado."
            onRetry={() => {
              void loadTags();
            }}
          />
        ) : (
          <MarketplaceTagsCard
            tags={tags}
            onSaved={() => {
              void loadTags();
            }}
          />
        )}
      </div>
    </div>
  );
}
