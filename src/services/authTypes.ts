export interface SafeAuthUser {
  id: string;
  email: string;
  phone?: string;
  displayName: string;
  nickname?: string;
  role: "owner" | "guest";
  hasPassword: boolean;
  hasGoogle: boolean;
  createdAt: number;
  lastLoginAt?: number;
}
