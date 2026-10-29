import { Header } from "@/components/Header/page";
import { LoadingSkeleton } from "@/components/layout/loading-skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <LoadingSkeleton />
      </main>
    </div>
  );
}
