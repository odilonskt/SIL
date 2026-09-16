import { FeedbackChart } from "../../components/dashboard/feedback-chart";
import { RecentActivity } from "../../components/dashboard/recent-activity";
import { StatsCards } from "../../components/dashboard/stats-cards";
import { Header } from "../../components/Header/page";

export default function DashboardPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">Dashboard</h1>
          <p className="text-muted-foreground mt-2">
            Visão geral do seu sistema de feedback
          </p>
        </div>

        <StatsCards />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-8">
          <div className="lg:col-span-2">
            <FeedbackChart />
          </div>
          <div>
            <RecentActivity />
          </div>
        </div>
      </main>
    </div>
  );
}
