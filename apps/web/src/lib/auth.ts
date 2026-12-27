
import { apiRequest } from "./api";

export interface User {
  id: string;
  name: string;
  email?: string;
  city: string;
  address: string;
  diet: "VEG" | "NON_VEG" | "JAIN" | "EGGETARIAN";
  allergens: string[];
  defaultBudget: number;
}

interface AuthResponse {
  success: boolean;
  message: string;
  token: string;
  user: User;
}

interface ProfileResponse {
  success: boolean;
  user: User;
}

export interface RegisterData {
  name: string;
  email: string;
  password: string;
  city: string;
  address: string;
  diet: User["diet"];
  allergens: string[];
  defaultBudget: number;
}

export interface LoginData {
  email: string;
  password: string;
}

const TOKEN_KEY = "twiggy_token";

// Register a new user
export async function register(data: RegisterData) {
  const response = await apiRequest<AuthResponse>(
    "/api/auth/register",
    {
      method: "POST",
      body: JSON.stringify(data),
    },
  );

  sessionStorage.setItem(TOKEN_KEY, response.token);

  return response.user;
}

// Login existing user
export async function login(data: LoginData) {
  const response = await apiRequest<AuthResponse>(
    "/api/auth/login",
    {
      method: "POST",
      body: JSON.stringify(data),
    },
  );

  sessionStorage.setItem(TOKEN_KEY, response.token);

  return response.user;
}

// Get saved authentication token
export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

// Get authenticated user's profile
export async function getCurrentUser() {
  const token = getToken();

  if (!token) {
    throw new Error("Please log in to continue.");
  }

  const response = await apiRequest<ProfileResponse>(
    "/api/auth/me",
    {},
    token,
  );

  return response.user;
}

// Logout
export function logout() {
  sessionStorage.removeItem(TOKEN_KEY);
}
