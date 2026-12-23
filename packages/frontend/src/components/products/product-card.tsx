import { ChevronDown, Eye, MessageSquare } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { safeImageUrl } from "@/lib/image-url";

import { formatPrice, STATUS_LABEL, STATUS_VARIANT } from "./product-format";
import type { Product } from "./types";

interface ProductCardProps {
  product: Product;
  isAdmin: boolean;
  onEdit: (product: Product) => void;
  onStatusChange: (product: Product, action: "approve" | "reject" | "archive") => void;
  onDelete: (product: Product) => void;
}

export function ProductCard({
  product,
  isAdmin,
  onEdit,
  onStatusChange,
  onDelete,
}: Readonly<ProductCardProps>): React.JSX.Element {
  return (
    <Card className="h-full">
      <CardContent className="flex h-full flex-col gap-4 pt-6">
        <div className="flex min-w-0 flex-1 gap-3">
          {safeImageUrl(product.imageUrl) && (
            // Host arbitrário do marketplace: sem allowlist o otimizador do Next não serve, então <img> com
            // lazy + decode assíncrono mantém a lista leve (o tamanho fixo por CSS evita salto de layout).
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={safeImageUrl(product.imageUrl)}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-12 w-12 shrink-0 rounded-md object-cover"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 break-words font-medium">{product.name}</span>
              {isAdmin && (
                <Badge variant={STATUS_VARIANT[product.status]}>
                  {STATUS_LABEL[product.status]}
                </Badge>
              )}
              <Badge variant="outline">{product.category.name}</Badge>
            </div>
            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{product.description}</p>
            <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{formatPrice(product.price)}</span>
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
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                onEdit(product);
              }}
            >
              Editar
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  Status
                  <ChevronDown className="ms-1 h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {product.status !== "APPROVED" && (
                  <DropdownMenuItem
                    onClick={() => {
                      onStatusChange(product, "approve");
                    }}
                  >
                    Aprovar
                  </DropdownMenuItem>
                )}
                {product.status !== "REJECTED" && (
                  <DropdownMenuItem
                    onClick={() => {
                      onStatusChange(product, "reject");
                    }}
                  >
                    Rejeitar
                  </DropdownMenuItem>
                )}
                {product.status !== "ARCHIVED" && (
                  <DropdownMenuItem
                    onClick={() => {
                      onStatusChange(product, "archive");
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
                onDelete(product);
              }}
            >
              Excluir
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
