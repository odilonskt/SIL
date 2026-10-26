export type UserRole = "USER" | "ADMIN" | "SUPPORT" | "ANALYST";

export interface AppUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

export interface UsersListResponse {
  users: AppUser[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}
