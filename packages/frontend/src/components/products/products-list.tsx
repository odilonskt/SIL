"use client";

import { useCallback, useEffect, useState } from "react";

import { ChevronDown, Eye, MessageSquare, Plus, Tags } from "lucide-react";
import { useSearchParams } from "next/navigation";

import { useAuth } from "@/components/auth/auth-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { CategoriesManagerDialog } from "./categories-manager-dialog";
import { ProductFormDialog } from "./product-form-dialog";
import type { Category, Product, ProductStats, ProductStatus, ProductsListResponse } from "./types";

const STATUS_LABEL: Record<ProductStatus, string> = {
  PENDING: "Pendente",
  APPROVED: "Aprovado",
  REJECTED: "Rejeitado",
  ARCHIVED: "Arquivado",
};

const STATUS_VARIANT: Record<ProductStatus, "default" | "secondary" | "destructive" | "outline"> = {
  PENDING: "secondary",
  APPROVED: "default",
  REJECTED: "destructive",
  ARCHIVED: "outline",
};

const PAGE_SIZE = 10;

function formatPrice(value: number | null): string {
  if (value === null) {
    return "—";
  }
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

export function ProductsList() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get("search") ?? "";

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [meta, setMeta] = useState<ProductsListResponse["meta"] | null>(null);
  const [stats, setStats] = useState<ProductStats | null>(null);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [page, setPage] = useState(1);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isCategoriesDialogOpen, setIsCategoriesDialogOpen] = useState(false);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 400);
    return () => clearTimeout(timeout);
  }, [search]);

  const loadCategories = useCallback(async () => {
    try {
      const response = await api.get<Category[]>("/categories");
      setCategories(response.data);
    } catch {
      // Filtro/form de categoria fica vazio — não é crítico pra listagem em si.
    }
  }, []);

  useEffect(() => {
    if (!user) {
      return;
    }
    void loadCategories();
    api
      .get<ProductStats>("/products/stats")
      .then((response) => setStats(response.data))
      .catch(() => {
        // Sem dado real disponível — a tira de estatísticas simplesmente não aparece.
      });
  }, [user, loadCategories]);

  const loadProducts = useCallback(async () => {
    setIsLoadingProducts(true);
    setError("");
    try {
      const response = await api.get<ProductsListResponse>("/products", {
        params: {
          page,
          limit: PAGE_SIZE,
          category: categoryFilter !== "all" ? categoryFilter : undefined,
          search: debouncedSearch || undefined,
        },
      });
      setProducts(response.data.products);
      setMeta(response.data.meta);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao carregar produtos"));
    } finally {
      setIsLoadingProducts(false);
    }
  }, [page, categoryFilter, debouncedSearch]);

  useEffect(() => {
    if (user) {
      void loadProducts();
    }
  }, [user, loadProducts]);

  const handleDelete = async (product: Product): Promise<void> => {
    if (!window.confirm(`Excluir "${product.name}"? Essa ação não pode ser desfeita.`)) {
      return;
    }
    try {
      await api.delete(`/products/${product.id}`);
      await loadProducts();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao excluir o produto"));
    }
  };

  const handleStatusChange = async (
    product: Product,
    action: "approve" | "reject" | "archive"
  ): Promise<void> => {
    try {
      await api.patch(`/products/${product.id}/${action}`);
      await loadProducts();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao atualizar o status do produto"));
    }
  };

  if (isAuthLoading) {
    return <Skeleton className="h-64 rounded-lg" />;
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

      {stats && (
        <div className="mt-6 grid grid-cols-3 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Produtos aprovados
              </CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold">{stats.totalProducts}</CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Visualizações
              </CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold">{stats.totalViews}</CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Feedbacks</CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold">{stats.totalFeedbacks}</CardContent>
          </Card>
        </div>
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Input
          placeholder="Buscar produtos..."
          aria-label="Buscar produtos"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-sm"
        />
        <Select
          value={categoryFilter}
          onValueChange={(value) => {
            setCategoryFilter(value);
            setPage(1);
          }}
        >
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

      <div className="mt-6">{renderProductsBody()}</div>

      {meta && meta.totalPages > 1 && renderPagination()}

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
      return (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-24 rounded-lg" />
          ))}
        </div>
      );
    }
    if (products.length === 0) {
      return (
        <p className="py-8 text-center text-sm text-muted-foreground">Nenhum produto encontrado.</p>
      );
    }
    return (
      <ul className="space-y-3">
        {products.map((product) => (
          <li key={product.id}>
            <Card>
              <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 flex-1 gap-3">
                  {product.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.imageUrl}
                      alt=""
                      className="h-12 w-12 shrink-0 rounded-md object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{product.name}</span>
                      {isAdmin && (
                        <Badge variant={STATUS_VARIANT[product.status]}>
                          {STATUS_LABEL[product.status]}
                        </Badge>
                      )}
                      <Badge variant="outline">{product.category.name}</Badge>
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                      {product.description}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {formatPrice(product.price)}
                      </span>
                      <span className="flex items-center gap-1">
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        {product._count.views}
                      </span>
                      <span className="flex items-center gap-1">
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        {product._count.feedbacks}
                      </span>
                    </div>
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingProduct(product);
                        setIsFormOpen(true);
                      }}
                    >
                      Editar
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="sm">
                          Status
                          <ChevronDown className="ml-1 h-3.5 w-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {product.status !== "APPROVED" && (
                          <DropdownMenuItem
                            onClick={() => {
                              void handleStatusChange(product, "approve");
                            }}
                          >
                            Aprovar
                          </DropdownMenuItem>
                        )}
                        {product.status !== "REJECTED" && (
                          <DropdownMenuItem
                            onClick={() => {
                              void handleStatusChange(product, "reject");
                            }}
                          >
                            Rejeitar
                          </DropdownMenuItem>
                        )}
                        {product.status !== "ARCHIVED" && (
                          <DropdownMenuItem
                            onClick={() => {
                              void handleStatusChange(product, "archive");
                            }}
                          >
                            Arquivar
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      onClick={() => {
                        void handleDelete(product);
                      }}
                    >
                      Excluir
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    );
  }

  function renderPagination(): React.JSX.Element {
    if (!meta || meta.totalPages <= 1) {
      return <></>;
    }
    return (
      <div className="mt-6 flex items-center justify-center gap-3">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
        >
          Anterior
        </Button>
        <span className="text-sm text-muted-foreground">
          Página {meta.page} de {meta.totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= meta.totalPages}
          onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
        >
          Próxima
        </Button>
      </div>
    );
  }
}
