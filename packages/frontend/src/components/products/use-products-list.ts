"use client";

import { useCallback, useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { useAuth } from "@/components/auth/auth-provider";
import { useLatestRequest } from "@/hooks/use-latest-request";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { PAGE_SIZE } from "./product-format";
import type { Category, Product, ProductStats, ProductsListResponse } from "./types";

type StatusAction = "approve" | "reject" | "archive";

interface ProductsListState {
  user: ReturnType<typeof useAuth>["user"];
  isAuthLoading: boolean;
  isAdmin: boolean;
  categories: Category[];
  products: Product[];
  meta: ProductsListResponse["meta"] | null;
  stats: ProductStats | null;
  isLoadingProducts: boolean;
  error: string;
  search: string;
  setSearch: (value: string) => void;
  categoryFilter: string;
  handleCategoryChange: (value: string) => void;
  clearFilters: () => void;
  page: number;
  setPage: (update: (page: number) => number) => void;
  loadCategories: () => Promise<void>;
  loadProducts: () => Promise<void>;
  productToDelete: Product | null;
  setProductToDelete: (product: Product | null) => void;
  isDeleting: boolean;
  handleDelete: (product: Product) => Promise<void>;
  handleStatusChange: (product: Product, action: StatusAction) => Promise<void>;
}

/**
 * Estado e chamadas da listagem de produtos. Busca, categoria e página vão ao
 * backend como query params; o cliente nunca filtra a lista.
 */
export function useProductsList(): ProductsListState {
  const { user, isLoading: isAuthLoading } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const searchParams = useSearchParams();
  const urlSearch = searchParams.get("search") ?? "";

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [meta, setMeta] = useState<ProductsListResponse["meta"] | null>(null);
  const [stats, setStats] = useState<ProductStats | null>(null);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [error, setError] = useState("");
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [search, setSearch] = useState(urlSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(urlSearch);
  const [previousUrlSearch, setPreviousUrlSearch] = useState(urlSearch);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const startProductsRequest = useLatestRequest();

  // A busca do cabeçalho muda só a URL quando já estamos em /products.
  // shortcut: depois de editar a busca da página, repetir o mesmo termo no cabeçalho não faz nada;
  // resolver quando o campo da página também escrever na URL.
  if (urlSearch !== previousUrlSearch) {
    setPreviousUrlSearch(urlSearch);
    setSearch(urlSearch);
  }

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
    // Só a requisição mais recente vale: a anterior é abortada e uma resposta velha nunca sobrescreve a nova.
    const { signal } = startProductsRequest();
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
        signal,
      });
      if (signal.aborted) {
        return;
      }
      setProducts(response.data.products);
      setMeta(response.data.meta);
    } catch (err) {
      if (signal.aborted) {
        return;
      }
      setError(getApiErrorMessage(err, "Erro ao carregar produtos"));
    } finally {
      if (!signal.aborted) {
        setIsLoadingProducts(false);
      }
    }
  }, [page, categoryFilter, debouncedSearch, startProductsRequest]);

  useEffect(() => {
    if (user) {
      void loadProducts();
    }
  }, [user, loadProducts]);

  const handleCategoryChange = (value: string): void => {
    setCategoryFilter(value);
    setPage(1);
  };

  // Zera também o valor com atraso, para pedir a lista uma vez só.
  const clearFilters = (): void => {
    setSearch("");
    setDebouncedSearch("");
    setCategoryFilter("all");
    setPage(1);
  };

  const handleDelete = async (product: Product): Promise<void> => {
    setIsDeleting(true);
    try {
      await api.delete(`/products/${product.id}`);
      await loadProducts();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao excluir o produto"));
    } finally {
      setIsDeleting(false);
      setProductToDelete(null);
    }
  };

  const handleStatusChange = async (product: Product, action: StatusAction): Promise<void> => {
    try {
      await api.patch(`/products/${product.id}/${action}`);
      await loadProducts();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao atualizar o status do produto"));
    }
  };

  return {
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
  };
}
