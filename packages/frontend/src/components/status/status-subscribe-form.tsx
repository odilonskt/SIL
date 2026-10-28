"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import api from "@/lib/api";

export function StatusSubscribeForm() {
  const t = useTranslations("Status.subscribe");
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<"success" | "error" | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setResult(null);
    try {
      await api.post("/status/subscribe", { email });
      setResult("success");
      setEmail("");
    } catch {
      setResult("error");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card className="mt-8">
      <CardHeader>
        <CardTitle className="text-base">{t("heading")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <Label htmlFor="statusSubscribeEmail" className="sr-only">
            {t("emailPlaceholder")}
          </Label>
          <Input
            id="statusSubscribeEmail"
            type="email"
            required
            placeholder={t("emailPlaceholder")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={isSubmitting}
            className="flex-1"
          />
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? t("submitting") : t("submit")}
          </Button>
        </form>
        {result === "success" && (
          <Alert className="mt-3">
            <AlertDescription>{t("success")}</AlertDescription>
          </Alert>
        )}
        {result === "error" && (
          <Alert variant="destructive" className="mt-3">
            <AlertDescription>{t("error")}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
