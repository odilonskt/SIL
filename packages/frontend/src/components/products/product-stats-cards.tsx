import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import type { ProductStats } from "./types";

export function ProductStatsCards({ stats }: Readonly<{ stats: ProductStats }>): React.JSX.Element {
  return (
    <div className="stagger-in mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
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
          <CardTitle className="text-sm font-medium text-muted-foreground">Visualizações</CardTitle>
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
  );
}
