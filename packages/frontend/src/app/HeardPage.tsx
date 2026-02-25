"use client";

import { useAuth } from "@/components/auth/auth-provider";
import { AvatarDropdown } from "@/components/auth/avatar-dropdown";
import Link from "next/link";

export default function HeardPage() {
  const { user, isLoading } = useAuth();
  const isAuthenticated = !!user;

  return (
    <main>
      <div className="navbar bg-base-100 shadow-sm">
        <div className="flex-1">
          <Link href="/" className="btn btn-ghost text-xl">
            Meu Sistema
          </Link>
        </div>

        <div className="flex gap-3 items-center">
          <input
            type="text"
            placeholder="Search"
            className="input input-bordered w-24 md:w-auto"
          />

          {isLoading ? (
            <div className="skeleton w-10 h-10 rounded-full"></div>
          ) : isAuthenticated ? (
            <AvatarDropdown />
          ) : (
            <div className="flex gap-2">
              <Link href="/login" className="btn btn-ghost">
                Login
              </Link>
              <Link href="/register" className="btn btn-primary">
                Cadastro
              </Link>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
