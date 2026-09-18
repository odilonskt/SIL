"use client";

import { useAuth } from "@/components/auth/auth-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { ActivityFeed } from "./activity-feed";

const profileSchema = z.object({
  bio: z
    .string()
    .max(280, "Bio deve ter no máximo 280 caracteres")
    .optional()
    .or(z.literal("")),
  phone: z
    .string()
    .regex(/^\+?[\d\s-]+$/, "Número de telefone inválido")
    .optional()
    .or(z.literal("")),
  website: z
    .string()
    .url("Website deve ser uma URL válida")
    .optional()
    .or(z.literal("")),
  imageUrl: z
    .string()
    .url("URL da imagem inválida")
    .optional()
    .or(z.literal("")),
});

type ProfileFormData = z.infer<typeof profileSchema>;

function getInitials(name: string) {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export function ProfileForm() {
  const { user, isLoading: isAuthLoading, refreshUser } = useAuth();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<ProfileFormData>({
    resolver: zodResolver(profileSchema),
    defaultValues: { bio: "", phone: "", website: "", imageUrl: "" },
  });

  useEffect(() => {
    if (user?.profile) {
      reset({
        bio: user.profile.bio ?? "",
        phone: user.profile.phone ?? "",
        website: user.profile.website ?? "",
        imageUrl: user.profile.imageUrl ?? "",
      });
    }
  }, [user, reset]);

  const imageUrl = watch("imageUrl");

  const onSubmit = async (data: ProfileFormData) => {
    setIsSaving(true);
    setError("");
    setSuccess(false);

    try {
      await api.put("/auth/profile", {
        bio: data.bio || undefined,
        phone: data.phone || undefined,
        website: data.website || undefined,
        imageUrl: data.imageUrl || undefined,
      });
      await refreshUser();
      setSuccess(true);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao salvar o perfil"));
    } finally {
      setIsSaving(false);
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
        <p className="text-muted-foreground">
          Você precisa estar logado para ver seu perfil.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight">Meu Perfil</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Gerencie suas informações pessoais
      </p>

      <ActivityFeed className="mt-6" />

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-lg">Informações da conta</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center gap-4">
            <Avatar size="xl">
              {imageUrl ? (
                <AvatarImage src={imageUrl} alt={user.name} />
              ) : null}
              <AvatarFallback className="text-lg">
                {getInitials(user.name)}
              </AvatarFallback>
            </Avatar>
            <div>
              <p className="font-medium">{user.name}</p>
              <p className="text-sm text-muted-foreground">{user.email}</p>
            </div>
          </div>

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

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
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
              {errors.bio && (
                <p className="mt-1 text-sm text-destructive">{errors.bio.message}</p>
              )}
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

            <div>
              <Label htmlFor="imageUrl" className="mb-2 block text-sm font-medium">
                URL da foto de perfil
              </Label>
              <Input
                id="imageUrl"
                placeholder="https://exemplo.com/foto.jpg"
                {...register("imageUrl")}
                disabled={isSaving}
              />
              {errors.imageUrl && (
                <p className="mt-1 text-sm text-destructive">
                  {errors.imageUrl.message}
                </p>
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
