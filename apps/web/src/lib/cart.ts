
import { apiRequest } from "./api";
import { getToken } from "./auth";

export interface CartItem {
  id: string;
  dishId: string;
  quantity: number;
  dish: {
    id: string;
    name: string;
    price: number;
    vegType: "VEG" | "EGG" | "NONVEG";
    allergens: string[];
    restaurantId: string;
  };
}

export interface Cart {
  id: string;
  restaurantId: string | null;
  items: CartItem[];
  restaurant: {
    id: string;
    name: string;
    isOpen: boolean;
  } | null;
}

export interface CartResponse {
  success: boolean;
  message?: string;
  cart: Cart | null;
  totalItems: number;
  totalAmount: number;
}

export async function getCart(): Promise<CartResponse> {
  const token = getToken();

  if (!token) {
    throw new Error("Please log in to view your cart.");
  }

  return apiRequest<CartResponse>("/api/cart", {}, token);
}

export async function addToCart(dishId: string, quantity = 1) {
  const token = getToken();

  if (!token) {
    throw new Error("Please log in to add dishes.");
  }

  return apiRequest(
    "/api/cart/items",
    {
      method: "POST",
      body: JSON.stringify({ dishId, quantity }),
    },
    token,
  );
}

export async function removeFromCart(dishId: string) {
  const token = getToken();

  if (!token) {
    throw new Error("Please log in to update your cart.");
  }

  return apiRequest(
    `/api/cart/items/${encodeURIComponent(dishId)}`,
    { method: "DELETE" },
    token,
  );
}
