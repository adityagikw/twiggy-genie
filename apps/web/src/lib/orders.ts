
import { apiRequest } from "./api";
import { getToken } from "./auth";

export interface OrderPreview {
  restaurant: {
    id: string;
    name: string;
  };
  items: {
    dishId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }[];
  totalItems: number;
  preparationMinutes: number;
  estimatedMinutes: number;
  totalAmount: number;
  deliveryAddress: string;
  city: string;
  defaultBudget: number;
  requiresExtraConfirmation: boolean;
}

export interface PreviewResponse {
  success: boolean;
  message: string;
  confirmationId: string;
  expiresAt: string;
  order: OrderPreview;
}

export interface PlaceOrderResponse {
  success: boolean;
  message: string;
  order: {
    id: string;
    status: string;
    restaurant: {
      id: string;
      name: string;
    };
    items: {
      dishId: string;
      dishName: string;
      unitPrice: number;
      quantity: number;
    }[];
    totalItems: number;
    totalAmount: number;
    deliveryAddress: string;
    createdAt: string;
  };
}

export async function previewOrder(): Promise<PreviewResponse> {
  const token = getToken();

  if (!token) {
    throw new Error("Please log in to preview your order.");
  }

  return apiRequest<PreviewResponse>(
    "/api/orders/preview",
    { method: "POST" },
    token,
  );
}

export async function placeOrder(
  confirmationId: string,
  extraConfirmation = false,
): Promise<PlaceOrderResponse> {
  const token = getToken();

  if (!token) {
    throw new Error("Please log in to place your order.");
  }

  return apiRequest<PlaceOrderResponse>(
    "/api/orders/place",
    {
      method: "POST",
      body: JSON.stringify({
        confirmationId,
        extraConfirmation,
      }),
    },
    token,
  );
}
