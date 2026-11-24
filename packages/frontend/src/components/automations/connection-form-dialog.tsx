"use client";

import { useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { buildConnectionCredential } from "./build-connection-credential";
import { ConnectionPlatformFields } from "./connection-platform-fields";
import { connectionSchema, type ConnectionFormData } from "./connection-schema";
import { PLATFORM_LABEL, type SocialConnection } from "./types";

interface ConnectionFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (connection: SocialConnection) => void;
}

export function ConnectionFormDialog({
  open,
  onOpenChange,
  onCreated,
}: Readonly<ConnectionFormDialogProps>) {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const {
    register,
    control,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<ConnectionFormData>({
    resolver: zodResolver(connectionSchema),
    defaultValues: { platform: "TELEGRAM", label: "" },
  });

  const platform = watch("platform");

  const onSubmit = async (data: ConnectionFormData) => {
    const built = buildConnectionCredential(data);
    if ("error" in built) {
      setError(built.error);
      return;
    }

    setIsSaving(true);
    setError("");
    try {
      const response = await api.post<SocialConnection>("/automation/connections", {
        platform: data.platform,
        label: data.label,
        credential: JSON.stringify(built.credential),
      });
      onCreated(response.data);
      onOpenChange(false);
      reset({ platform: "TELEGRAM", label: "" });
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao conectar o canal"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Conectar canal</DialogTitle>
          <DialogDescription className="sr-only">
            Informe as credenciais do canal que será conectado.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
          <div>
            <Label className="mb-2 block text-sm font-medium">Plataforma</Label>
            <Controller
              name="platform"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(v) => field.onChange(v)}
                  disabled={isSaving}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="TELEGRAM">{PLATFORM_LABEL.TELEGRAM}</SelectItem>
                    <SelectItem value="DISCORD">{PLATFORM_LABEL.DISCORD}</SelectItem>
                    <SelectItem value="WHATSAPP">{PLATFORM_LABEL.WHATSAPP}</SelectItem>
                    <SelectItem value="WHATSAPP_ASSISTED">
                      {PLATFORM_LABEL.WHATSAPP_ASSISTED}
                    </SelectItem>
                    <SelectItem value="INSTAGRAM">{PLATFORM_LABEL.INSTAGRAM}</SelectItem>
                    <SelectItem value="X">{PLATFORM_LABEL.X}</SelectItem>
                    <SelectItem value="POSTIZ">{PLATFORM_LABEL.POSTIZ}</SelectItem>
                    <SelectItem value="WECHAT">{PLATFORM_LABEL.WECHAT}</SelectItem>
                    <SelectItem value="WEIBO">{PLATFORM_LABEL.WEIBO}</SelectItem>
                    <SelectItem value="VK">{PLATFORM_LABEL.VK}</SelectItem>
                    <SelectItem value="LINE">{PLATFORM_LABEL.LINE}</SelectItem>
                    <SelectItem value="NOTION">{PLATFORM_LABEL.NOTION}</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <div>
            <Label htmlFor="label" className="mb-2 block text-sm font-medium">
              Nome da conexão
            </Label>
            <Input
              id="label"
              placeholder="Ex.: Canal de ofertas"
              {...register("label")}
              disabled={isSaving}
            />
            {errors.label && (
              <p className="mt-1 text-sm text-destructive">{errors.label.message}</p>
            )}
          </div>

          <ConnectionPlatformFields platform={platform} register={register} isSaving={isSaving} />

          <DialogFooter>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Conectando..." : "Conectar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
