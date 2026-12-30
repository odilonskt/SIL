"use client";

import { RequireRole } from "@/components/auth/require-role";
import { AdminSidebar } from "@/components/layout/admin-sidebar";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <RequireRole roles={["ADMIN"]}>
      <DashboardShell title="Admin" sidebar={<AdminSidebar />}>
        {children}
      </DashboardShell>
    </RequireRole>
  );
}
