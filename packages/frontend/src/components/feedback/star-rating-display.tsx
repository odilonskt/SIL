import { Star } from "lucide-react";

import { cn } from "@/lib/utils";

export function StarRatingDisplay({ rating }: Readonly<{ rating: number }>) {
  return (
    <div className="flex items-center gap-0.5" aria-label={`${rating} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          aria-hidden="true"
          className={cn(
            "h-4 w-4",
            star <= rating ? "fill-primary text-foreground" : "text-muted-foreground"
          )}
        />
      ))}
    </div>
  );
}
