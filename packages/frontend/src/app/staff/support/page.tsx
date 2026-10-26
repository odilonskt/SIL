import { RequireRole } from "@/components/auth/require-role";
import { AdminTicketsSection } from "@/components/support/admin-tickets-section";
import { StaffUserSearch } from "@/components/support/staff-user-search";

export default function StaffSupportPage() {
  return (
    <RequireRole roles={["ADMIN", "SUPPORT"]}>
      <div className="space-y-6">
        <StaffUserSearch />
        <AdminTicketsSection />
      </div>
    </RequireRole>
  );
}
