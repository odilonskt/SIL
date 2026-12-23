"use client";

import { useRef, useState } from "react";

import { Plus, Tags } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { SHOWCASE_OFFERS } from "@/components/home/showcase-offers";
import { ProductsSkeleton } from "@/components/skeletons/page-skeletons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { LiveRegion } from "@/components/ui/live-region";
import { ScrollCarousel } from "@/components/ui/scroll-carousel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SkeletonList } from "@/components/ui/skeleton";

import { CategoriesManagerDialog } from "./categories-manager-dialog";
import { OfferShowcaseCard } from "./offer-showcase-card";
import { ProductCard } from "./product-card";
import { ProductFormDialog } from "./product-form-dialog";
import { ProductStatsCards } from "./product-stats-cards";
import { ProductsPagination } from "./products-pagination";
import type { Product } from "./types";
import { useProductsList } from "./use-products-list";

export function ProductsList() {
  const tLive = useTranslations("Live");
  const tShow = useTranslations("Showcase");
  const {
    user,
    isAuthLoading,
    isAdmin,
    categories,
    products,
    meta,
    stats,
    isLoadingProducts,
    error,
    search,
    setSearch,
    categoryFilter,
    handleCategoryChange,
    clearFilters,
    page,
    setPage,
    loadCategories,
    loadProducts,
    productToDelete,
    setProductToDelete,
    isDeleting,
    handleDelete,
    handleStatusChange,
  } = useProductsList();

  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isCategoriesDialogOpen, setIsCategoriesDialogOpen] = useState(false);

  if (isAuthLoading) {
    return <ProductsSkeleton />;
  }

  if (!user) {
    return (
      <div className="py-16 text-center">
        <p className="text-muted-foreground">Você precisa estar logado para ver os produtos.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Produtos</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Catálogo de produtos disponíveis para campanhas e links de afiliado
          </p>
        </div>
        {isAdmin && (
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => setIsCategoriesDialogOpen(true)}>
              <Tags className="mr-2 h-4 w-4" />
              Categorias
            </Button>
            <Button
              onClick={() => {
                setEditingProduct(null);
                setIsFormOpen(true);
              }}
            >
              <Plus className="mr-2 h-4 w-4" />
              Novo produto
            </Button>
          </div>
        )}
      </div>

      {stats && <ProductStatsCards stats={stats} />}

      <section aria-labelledby="showcase-title" className="mt-6">
        <h2 id="showcase-title" className="text-lg font-semibold">
          {tShow("productsTitle")}
        </h2>
        <p className="mb-4 text-sm text-muted-foreground">
          {tShow("productsHint")} {tShow("disclaimer")}
        </p>
        <ScrollCarousel
          label={tShow("carouselLabel")}
          prevLabel={tShow("prev")}
          nextLabel={tShow("next")}
        >
          {SHOWCASE_OFFERS.map((offer) => (
            <OfferShowcaseCard key={offer.id} offer={offer} />
          ))}
        </ScrollCarousel>
      </section>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Input
          ref={searchRef}
          placeholder="Buscar produtos..."
          aria-label="Buscar produtos"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-sm"
        />
        <Select value={categoryFilter} onValueChange={handleCategoryChange}>
          <SelectTrigger className="sm:w-56" aria-label="Filtrar por categoria">
            <SelectValue placeholder="Todas as categorias" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as categorias</SelectItem>
            {categories.map((category) => (
              <SelectItem key={category.id} value={category.id}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {error && (
        <Alert variant="destructive" className="mt-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <LiveRegion>
        {isLoadingProducts
          ? tLive("loading")
          : tLive("results", { count: meta?.total ?? products.length })}
      </LiveRegion>

      <div className="mt-6" aria-busy={isLoadingProducts}>
        {renderProductsBody()}
      </div>

      {meta && meta.totalPages > 1 && (
        <ProductsPagination page={page} meta={meta} onPageChange={setPage} />
      )}

      <ConfirmDialog
        open={productToDelete !== null}
        title="Excluir produto"
        description={`Excluir "${productToDelete?.name ?? ""}"? Essa ação não pode ser desfeita.`}
        confirmLabel="Excluir"
        destructive
        isPending={isDeleting}
        onConfirm={() => {
          if (productToDelete) {
            void handleDelete(productToDelete);
          }
        }}
        onCancel={() => setProductToDelete(null)}
      />

      {isAdmin && (
        <>
          <ProductFormDialog
            open={isFormOpen}
            onOpenChange={setIsFormOpen}
            categories={categories}
            product={editingProduct}
            onSaved={() => {
              void loadProducts();
            }}
          />
          <CategoriesManagerDialog
            open={isCategoriesDialogOpen}
            onOpenChange={setIsCategoriesDialogOpen}
            onChanged={() => {
              void loadCategories();
            }}
          />
        </>
      )}
    </div>
  );

  function renderProductsBody(): React.JSX.Element {
    if (isLoadingProducts) {
      return <SkeletonList count={3} />;
    }
    if (products.length === 0) {
      return (
        <div className="py-8 text-center">
          <p className="text-sm text-muted-foreground">Nenhum produto encontrado.</p>
          {(search !== "" || categoryFilter !== "all") && (
            <Button
              variant="outline"
              className="mt-3 h-11"
              onClick={() => {
                clearFilters();
                router.replace("/products");
                // O botão some junto com o estado vazio; sem isto o foco se perde.
                searchRef.current?.focus();
              }}
            >
              {tShow("clearFilters")}
            </Button>
          )}
        </div>
      );
    }
    return (
      <ul className="space-y-3">
        {products.map((product) => (
          <li key={product.id}>
            <ProductCard
              product={product}
              isAdmin={isAdmin}
              onEdit={(selected) => {
                setEditingProduct(selected);
                setIsFormOpen(true);
              }}
              onStatusChange={(selected, action) => {
                void handleStatusChange(selected, action);
              }}
              onDelete={setProductToDelete}
            />
          </li>
        ))}
      </ul>
    );
  }
}
