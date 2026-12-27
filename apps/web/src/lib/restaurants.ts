
import { apiRequest } from "./api";
import { getToken } from "./auth";

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  priceBand: string;
  isOpen: boolean;
  openHours: string;
}

export interface Dish {
  id: string;
  name: string;
  vegType: "VEG" | "EGG" | "NONVEG";
  jainFriendly: boolean;
  spiceLevel: string;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
}

export interface RestaurantResponse {
  success: boolean;
  count: number;
  restaurants: Restaurant[];
}

export interface MenuResponse {
  success: boolean;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
    isOpen: boolean;
  };
  count: number;
  dishes: Dish[];
}

export interface RestaurantFilters {
  city?: string;
  cuisine?: string;
  vegOnly?: boolean;
  maxPrice?: number;
  minRating?: number;
}

export async function getRestaurants(
  filters: RestaurantFilters = {},
): Promise<RestaurantResponse> {
  const token = getToken();

  if (!token) {
    throw new Error("Please log in to browse restaurants.");
  }

  const params = new URLSearchParams();

  if (filters.city) params.set("city", filters.city);
  if (filters.cuisine) params.set("cuisine", filters.cuisine);
  if (filters.vegOnly !== undefined) {
    params.set("vegOnly", String(filters.vegOnly));
  }
  if (filters.maxPrice !== undefined) {
    params.set("maxPrice", String(filters.maxPrice));
  }
  if (filters.minRating !== undefined) {
    params.set("minRating", String(filters.minRating));
  }

  const query = params.toString();

  return apiRequest<RestaurantResponse>(
    `/api/restaurants${query ? `?${query}` : ""}`,
    {},
    token,
  );
}

export async function getRestaurantMenu(
  restaurantId: string,
): Promise<MenuResponse> {
  const token = getToken();

  if (!token) {
    throw new Error("Please log in to view restaurant menus.");
  }

  return apiRequest<MenuResponse>(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/menu`,
    {},
    token,
  );
}
