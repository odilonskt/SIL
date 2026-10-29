import { useTranslations } from "next-intl";

import { BoundaryScreen } from "@/components/layout/boundary-screen";

export default function NotFound() {
  const t = useTranslations("NotFound");

  return (
    <BoundaryScreen
      title={t("title")}
      description={t("description")}
      homeLabel={t("home")}
      dashboardLabel={t("dashboard")}
    />
  );
}
