"use client";

import { useCallback, useEffect, useState } from "react";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { MarketplaceKeyCards } from "@/components/affiliate-links/marketplace-key-cards";
import type { MarketplaceTag } from "@/components/affiliate-links/types";
import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import { CredentialsSkeleton } from "@/components/skeletons/page-skeletons";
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
import { ChannelsCredentialsCard } from "./channels-credentials-card";

export function CredentialsPage() {
  const t = useTranslations("Credentials");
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
    return <CredentialsSkeleton />;
  }

  if (!user) {
    return <SessionRequired message="Você precisa estar logado para ver suas credenciais." />;
  }

  return (
    <div className="mx-auto max-w-3xl">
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
        <section aria-labelledby="credentials-marketplaces" className="space-y-3">
          <h2 id="credentials-marketplaces" className="text-sm font-medium text-muted-foreground">
            {t("marketplaces")}
          </h2>
          {tagsError ? (
            <LoadError
              message="Não foi possível carregar suas tags de afiliado."
              onRetry={() => {
                void loadTags();
              }}
            />
          ) : (
            <MarketplaceKeyCards
              tags={tags}
              onSaved={() => {
                void loadTags();
              }}
            />
          )}
        </section>
        <section aria-labelledby="credentials-channels" className="space-y-3">
          <h2 id="credentials-channels" className="text-sm font-medium text-muted-foreground">
            {t("channels")}
          </h2>
          <ChannelsCredentialsCard />
        </section>
      </div>
    </div>
  );
}
