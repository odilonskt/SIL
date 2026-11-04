"use client";

import { useCallback, useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { validateReferral } from "@/lib/api";

const COOKIE = "ref";
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
// Mesmo alfabeto do backend (sem 0/O/1/I/L); o servidor continua sendo quem decide.
const REF_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{8}$/;

/** Maiúsculas e formato; `null` se não parece um código (nada é gravado ou enviado). */
export function normalizeRef(raw: string | null | undefined): string | null {
  const code = raw?.trim().toUpperCase() ?? "";
  return REF_PATTERN.test(code) ? code : null;
}

function readCookie(): string | null {
  const match = new RegExp(`(?:^|; )${COOKIE}=([^;]*)`).exec(document.cookie);
  return normalizeRef(match ? decodeURIComponent(match[1]) : null);
}

/** Só o código público de indicação vai no cookie (sem dado pessoal), ~30 dias, SameSite=Lax. */
function writeCookie(code: string) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE}=${code}; Max-Age=${MAX_AGE_SECONDS}; Path=/; SameSite=Lax${secure}`;
}

export function clearRefCookie() {
  document.cookie = `${COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
}

/**
 * Código de indicação do cadastro: `?ref=` (vence o cookie) ou cookie guardado antes.
 * `isValid` vem de GET /referrals/validate, sem revelar o dono; `null` enquanto não se sabe.
 */
export function useReferralRef() {
  const fromUrl = normalizeRef(useSearchParams()?.get("ref"));
  const [ref, setRef] = useState<string | null>(null);
  const [isValid, setIsValid] = useState<boolean | null>(null);

  useEffect(() => {
    if (fromUrl) {
      writeCookie(fromUrl);
    }
    setRef(fromUrl ?? readCookie());
  }, [fromUrl]);

  useEffect(() => {
    setIsValid(null);
    if (!ref) {
      return;
    }
    let cancelled = false;
    validateReferral(ref)
      .then((valid) => !cancelled && setIsValid(valid))
      .catch(() => !cancelled && setIsValid(null));
    return () => {
      cancelled = true;
    };
  }, [ref]);

  const clear = useCallback(() => {
    clearRefCookie();
    setRef(null);
  }, []);

  return { ref, isValid, clear };
}
