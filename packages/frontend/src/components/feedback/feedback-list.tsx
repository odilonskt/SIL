"use client";

import { useCallback, useEffect, useState } from "react";

import { Heart, Plus } from "lucide-react";

import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton, SkeletonList } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { FeedbackFormDialog } from "./feedback-form-dialog";
import { StarRatingDisplay } from "./star-rating-display";
import type { Feedback, FeedbackListResponse, ProductOption } from "./types";

const PAGE_SIZE = 10;

export function FeedbackList() {
  const { user, isLoading: isAuthLoading } = useAuth();

  const [products, setProducts] = useState<ProductOption[]>([]);
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [meta, setMeta] = useState<FeedbackListResponse["meta"] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const [productFilter, setProductFilter] = useState("all");
  const [onlyMine, setOnlyMine] = useState(false);
  const [page, setPage] = useState(1);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingFeedback, setEditingFeedback] = useState<Feedback | null>(null);
  const [deleting, setDeleting] = useState<Feedback | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!user) {
      return;
    }
    api
      .get<{ products: ProductOption[] }>("/products", { params: { limit: 50 } })
      .then((r) => setProducts(r.data.products))
      .catch(() => {});
  }, [user]);

  const loadFeedbacks = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await api.get<FeedbackListResponse>("/feedback", {
        params: {
          page,
          limit: PAGE_SIZE,
          productId: productFilter !== "all" ? productFilter : undefined,
          mine: onlyMine || undefined,
        },
      });
      setFeedbacks(response.data.feedbacks);
      setMeta(response.data.meta);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao carregar feedbacks"));
    } finally {
      setIsLoading(false);
    }
  }, [page, productFilter, onlyMine]);

  useEffect(() => {
    if (user) {
      void loadFeedbacks();
    }
  }, [user, loadFeedbacks]);

  const handleToggleLike = async (feedback: Feedback) => {
    // Otimista: atualiza a UI na hora e reverte se a chamada falhar, em vez
    // de esperar o round-trip pra um toggle tão simples.
    const nextLiked = !feedback.likedByMe;
    setFeedbacks((prev) =>
      prev.map((f) =>
        f.id === feedback.id
          ? {
              ...f,
              likedByMe: nextLiked,
              _count: { likes: f._count.likes + (nextLiked ? 1 : -1) },
            }
          : f
      )
    );
    try {
      await api.post(`/feedback/${feedback.id}/like`);
    } catch (err) {
      setFeedbacks((prev) =>
        prev.map((f) =>
          f.id === feedback.id
            ? {
                ...f,
                likedByMe: feedback.likedByMe,
                _count: { likes: feedback._count.likes },
              }
            : f
        )
      );
      setError(getApiErrorMessage(err, "Erro ao curtir o feedback"));
    }
  };

  const handleDelete = async (feedback: Feedback) => {
    setIsDeleting(true);
    try {
      await api.delete(`/feedback/${feedback.id}`);
      await loadFeedbacks();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao excluir o feedback"));
    } finally {
      setIsDeleting(false);
      setDeleting(null);
    }
  };

  if (isAuthLoading) {
    return <Skeleton className="h-64 w-full" />;
  }

  if (!user) {
    return <SessionRequired message="Você precisa estar logado para ver os feedbacks." />;
  }

  let feedbackListBody: React.JSX.Element;
  if (isLoading) {
    feedbackListBody = <SkeletonList count={3} />;
  } else if (feedbacks.length === 0) {
    feedbackListBody = (
      <p className="py-8 text-center text-sm text-muted-foreground">Nenhum feedback encontrado.</p>
    );
  } else {
    feedbackListBody = (
      <ul className="space-y-3">
        {feedbacks.map((feedback) => {
          const isOwner = feedback.userId === user.id;
          const canDelete = isOwner || user.role === "ADMIN";
          return (
            <li key={feedback.id}>
              <Card>
                <CardContent className="flex flex-col gap-2 pt-6 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StarRatingDisplay rating={feedback.rating} />
                      <span className="text-sm font-medium">{feedback.product.name}</span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{feedback.comment}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {feedback.user.name} ·{" "}
                      {new Date(feedback.createdAt).toLocaleDateString("pt-BR")}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={feedback.likedByMe ? "Descurtir" : "Curtir"}
                      className={feedback.likedByMe ? "text-destructive" : undefined}
                      onClick={() => {
                        void handleToggleLike(feedback);
                      }}
                    >
                      <Heart
                        className="mr-1.5 h-4 w-4"
                        fill={feedback.likedByMe ? "currentColor" : "none"}
                        aria-hidden="true"
                      />
                      {feedback._count.likes}
                    </Button>
                    {(isOwner || canDelete) && (
                      <>
                        {isOwner && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setEditingFeedback(feedback);
                              setIsFormOpen(true);
                            }}
                          >
                            Editar
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            onClick={() => setDeleting(feedback)}
                          >
                            Excluir
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Feedback</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Avaliações e comentários sobre os produtos
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingFeedback(null);
            setIsFormOpen(true);
          }}
        >
          <Plus className="mr-2 h-4 w-4" />
          Novo feedback
        </Button>
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Select
          value={productFilter}
          onValueChange={(v) => {
            setProductFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger className="sm:w-56" aria-label="Filtrar por produto">
            <SelectValue placeholder="Todos os produtos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os produtos</SelectItem>
            {products.map((product) => (
              <SelectItem key={product.id} value={product.id}>
                {product.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant={onlyMine ? "default" : "outline"}
          onClick={() => {
            setOnlyMine((v) => !v);
            setPage(1);
          }}
        >
          Meus feedbacks
        </Button>
      </div>

      {error && (
        <Alert variant="destructive" className="mt-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="mt-6">{feedbackListBody}</div>

      {meta && meta.totalPages > 1 && (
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
      )}

      <FeedbackFormDialog
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        products={products}
        feedback={editingFeedback}
        onSaved={() => {
          void loadFeedbacks();
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        title="Excluir feedback"
        description="Excluir esse feedback? Essa ação não pode ser desfeita."
        confirmLabel="Excluir"
        destructive
        isPending={isDeleting}
        onConfirm={() => {
          if (deleting) {
            void handleDelete(deleting);
          }
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
