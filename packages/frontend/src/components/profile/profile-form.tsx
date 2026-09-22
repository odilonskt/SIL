"use client";

import { useEffect, useRef, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { Camera, Loader2, X } from "lucide-react";
import { useForm } from "react-hook-form";
import * as z from "zod";

import { useAuth } from "@/components/auth/auth-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import api, { getAvatarUrl } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { ActivityFeed } from "./activity-feed";

const ACCEPTED_AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_AVATAR_SIZE_BYTES = 5 * 1024 * 1024;

const profileSchema = z.object({
  bio: z.string().max(280, "Bio deve ter no máximo 280 caracteres").optional().or(z.literal("")),
  phone: z
    .string()
    .regex(/^\+?[\d\s-]+$/, "Número de telefone inválido")
    .optional()
    .or(z.literal("")),
  website: z.url("Website deve ser uma URL válida").optional().or(z.literal("")),
});

type ProfileFormData = z.infer<typeof profileSchema>;

function getInitials(name: string): string {
  // sonarjs/null-dereference misfires here: `name` and the `.map` callback's
  // `n` are both plain, non-nullable `string`s (verified in isolation — this
  // pattern alone triggers the rule on any string parameter piped through
  // `.split().map()`), not an actual nullability the guard below can narrow.
  /* eslint-disable sonarjs/null-dereference */
  return (
    name
      .split(" ")
      .map((n) => n[0])
      .join("")
      /* eslint-enable sonarjs/null-dereference */
      .toUpperCase()
      .slice(0, 2)
  );
}

export function ProfileForm() {
  const { user, isLoading: isAuthLoading, refreshUser } = useAuth();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProfileFormData>({
    resolver: zodResolver(profileSchema),
    defaultValues: { bio: "", phone: "", website: "" },
  });

  useEffect(() => {
    if (user?.profile) {
      reset({
        bio: user.profile.bio ?? "",
        phone: user.profile.phone ?? "",
        website: user.profile.website ?? "",
      });
    }
  }, [user, reset]);

  const onSubmit = async (data: ProfileFormData) => {
    setIsSaving(true);
    setError("");
    setSuccess(false);

    try {
      await api.put("/auth/profile", {
        bio: data.bio ?? undefined,
        phone: data.phone ?? undefined,
        website: data.website ?? undefined,
      });
      await refreshUser();
      setSuccess(true);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao salvar o perfil"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) {
      return;
    }

    setAvatarError("");

    if (!ACCEPTED_AVATAR_TYPES.includes(file.type)) {
      setAvatarError("Envie uma imagem JPEG, PNG ou WEBP");
      return;
    }
    if (file.size > MAX_AVATAR_SIZE_BYTES) {
      setAvatarError("A imagem deve ter no máximo 5MB");
      return;
    }

    setIsUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append("avatar", file);
      await api.post("/auth/profile/avatar", formData);
      await refreshUser();
    } catch (err) {
      setAvatarError(getApiErrorMessage(err, "Erro ao enviar a foto"));
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarError("");
    setIsUploadingAvatar(true);
    try {
      await api.delete("/auth/profile/avatar");
      await refreshUser();
    } catch (err) {
      setAvatarError(getApiErrorMessage(err, "Erro ao remover a foto"));
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  if (isAuthLoading) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="h-64 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <p className="text-muted-foreground">Você precisa estar logado para ver seu perfil.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight">Meu Perfil</h1>
      <p className="mt-1 text-sm text-muted-foreground">Gerencie suas informações pessoais</p>

      <ActivityFeed className="mt-6" />

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-lg">Informações da conta</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center gap-4">
            <div className="relative">
              <Avatar size="xl">
                {user.profile?.imageUrl ? (
                  <AvatarImage
                    src={getAvatarUrl(user.profile.imageUrl)}
                    alt={user.name}
                    className="object-cover"
                  />
                ) : null}
                <AvatarFallback className="text-lg">{getInitials(user.name)}</AvatarFallback>
              </Avatar>
              <button
                type="button"
                aria-label="Alterar foto de perfil"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploadingAvatar}
                className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-50"
              >
                {isUploadingAvatar ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  void handleAvatarChange(e);
                }}
                className="sr-only"
                aria-hidden="true"
                tabIndex={-1}
              />
            </div>
            <div className="flex-1">
              <p className="font-medium">{user.name}</p>
              <p className="text-sm text-muted-foreground">{user.email}</p>
              {user.profile?.imageUrl && (
                <button
                  type="button"
                  onClick={() => {
                    void handleRemoveAvatar();
                  }}
                  disabled={isUploadingAvatar}
                  className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive disabled:pointer-events-none disabled:opacity-50"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  Remover foto
                </button>
              )}
            </div>
          </div>

          {avatarError && (
            <Alert variant="destructive">
              <AlertDescription>{avatarError}</AlertDescription>
            </Alert>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {success && (
            <Alert>
              <AlertDescription>Perfil atualizado com sucesso.</AlertDescription>
            </Alert>
          )}

          <form
            onSubmit={(e) => {
              void handleSubmit(onSubmit)(e);
            }}
            className="space-y-4"
            noValidate
          >
            <div>
              <Label htmlFor="bio" className="mb-2 block text-sm font-medium">
                Bio
              </Label>
              <textarea
                id="bio"
                rows={3}
                placeholder="Conte um pouco sobre você"
                className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                {...register("bio")}
                disabled={isSaving}
              />
              {errors.bio && <p className="mt-1 text-sm text-destructive">{errors.bio.message}</p>}
            </div>

            <div>
              <Label htmlFor="phone" className="mb-2 block text-sm font-medium">
                Telefone
              </Label>
              <Input
                id="phone"
                placeholder="+55 11 91234-5678"
                {...register("phone")}
                disabled={isSaving}
              />
              {errors.phone && (
                <p className="mt-1 text-sm text-destructive">{errors.phone.message}</p>
              )}
            </div>

            <div>
              <Label htmlFor="website" className="mb-2 block text-sm font-medium">
                Website
              </Label>
              <Input
                id="website"
                placeholder="https://seusite.com"
                {...register("website")}
                disabled={isSaving}
              />
              {errors.website && (
                <p className="mt-1 text-sm text-destructive">{errors.website.message}</p>
              )}
            </div>

            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Salvando..." : "Salvar alterações"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
