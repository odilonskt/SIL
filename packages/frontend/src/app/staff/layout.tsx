"use client";

import { RequireRole } from "@/components/auth/require-role";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { StaffSidebar } from "@/components/layout/staff-sidebar";

export default function StaffLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <RequireRole roles={["ADMIN", "SUPPORT", "ANALYST"]}>
      <DashboardShell title="Staff" sidebar={<StaffSidebar />}>
        {children}
      </DashboardShell>
    </RequireRole>
  );
}
