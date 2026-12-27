
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { createHash } from "node:crypto";

const CONFIRMATION_EXPIRY_MS = 5 * 60 * 1000;

const CITY_COORDINATES: Record<
  string,
  { lat: number; lng: number }
> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) ** 2;

  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function calculateEstimatedMinutes(
  restaurantLat: number,
  restaurantLng: number,
  customerLat: number | null,
  customerLng: number | null,
  customerCity: string,
  preparationMinutes: number
): number {
  const destination =
    customerLat !== null && customerLng !== null
      ? { lat: customerLat, lng: customerLng }
      : CITY_COORDINATES[customerCity];

  if (!destination) {
    throw new Error(`Delivery coordinates unavailable for ${customerCity}.`);
  }

  const distanceKm = calculateDistanceKm(
    restaurantLat,
    restaurantLng,
    destination.lat,
    destination.lng
  );

  return preparationMinutes + Math.ceil((distanceKm / 25) * 60);
}

function normalizeAllergen(value: string): string {
  return value.trim().toLowerCase().replace(/[_-]/g, " ").replace(/s$/, "");
}

function isDietAllowed(
  diet: string,
  vegType: string,
  jainFriendly: boolean
): boolean {
  if (diet === "VEG") return vegType === "VEG";

  if (diet === "JAIN") {
    return vegType === "VEG" && jainFriendly;
  }

  if (diet === "EGGETARIAN") {
    return vegType === "VEG" || vegType === "EGG";
  }

  return diet === "NON_VEG";
}

function hasAllergenConflict(
  dishAllergens: string[],
  userAllergens: string[]
): boolean {
  return dishAllergens.some((allergen) =>
    userAllergens.some(
      (userAllergen) =>
        normalizeAllergen(allergen) === normalizeAllergen(userAllergen)
    )
  );
}

export function createMcpServer(userId: string) {
  const server = new McpServer({
    name: "twiggy-genie",
    version: "1.0.0",
  });

  server.registerTool(
    "search_restaurants",
    {
      description:
        "Search restaurants in the authenticated user's city. Supports cuisine, vegetarian availability, maximum dish price, and minimum rating filters.",
      inputSchema: {
        city: z.string().optional(),
        cuisine: z.string().optional(),
        vegOnly: z.boolean().optional(),
        maxPrice: z.number().positive().optional(),
        minRating: z.number().min(0).max(5).optional(),
      },
    },
    async ({ city, cuisine, vegOnly, maxPrice, minRating }) => {
      try {
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: { city: true },
        });

        if (!user) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: "Authenticated user not found.",
              },
            ],
          };
        }

        const restaurants = await prisma.restaurant.findMany({
          where: {
            city: {
              equals: city ?? user.city,
              mode: "insensitive",
            },
            ...(cuisine
              ? {
                  cuisine: {
                    contains: cuisine,
                    mode: "insensitive" as const,
                  },
                }
              : {}),
            ...(minRating !== undefined
              ? { rating: { gte: minRating } }
              : {}),
            ...(vegOnly || maxPrice !== undefined
              ? {
                  dishes: {
                    some: {
                      ...(vegOnly ? { vegType: "VEG" as const } : {}),
                      ...(maxPrice !== undefined
                        ? { price: { lte: maxPrice } }
                        : {}),
                    },
                  },
                }
              : {}),
          },
          select: {
            id: true,
            name: true,
            city: true,
            cuisine: true,
            rating: true,
            priceBand: true,
            isOpen: true,
            openHours: true,
          },
          orderBy: [{ rating: "desc" }],
        });

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  success: true,
                  count: restaurants.length,
                  restaurants,
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (error) {
        console.error("MCP search_restaurants error:", error);

        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: "Restaurant search failed.",
            },
          ],
        };
      }
    }
  );


  server.registerTool(
    "get_menu",
    {
      description:
        "Get a restaurant's menu, automatically filtering dishes according to the authenticated user's diet and allergen restrictions.",
      inputSchema: {
        restaurantId: z.string().min(1),
      },
    },
    async ({ restaurantId }) => {
      try {
        const [restaurant, user] = await Promise.all([
          prisma.restaurant.findUnique({
            where: { id: restaurantId },
            select: {
              id: true,
              name: true,
              city: true,
              cuisine: true,
              rating: true,
              isOpen: true,
              dishes: {
                orderBy: [{ rating: "desc" }],
                select: {
                  id: true,
                  name: true,
                  vegType: true,
                  jainFriendly: true,
                  spiceLevel: true,
                  allergens: true,
                  price: true,
                  prepMinutes: true,
                  rating: true,
                },
              },
            },
          }),
          prisma.user.findUnique({
            where: { id: userId },
            select: {
              diet: true,
              allergens: true,
            },
          }),
        ]);

        if (!restaurant) {
          return {
            isError: true,
            content: [
              { type: "text" as const, text: "Restaurant not found." },
            ],
          };
        }

        if (!user) {
          return {
            isError: true,
            content: [
              { type: "text" as const, text: "Authenticated user not found." },
            ],
          };
        }

        const normalizeAllergen = (value: string) =>
          value.trim().toLowerCase().replace(/[_-]/g, " ").replace(/s$/, "");

        const allowedDishes = restaurant.dishes.filter((dish) => {
          const dietAllowed =
            user.diet === "VEG"
              ? dish.vegType === "VEG"
              : user.diet === "JAIN"
                ? dish.vegType === "VEG" && dish.jainFriendly
                : user.diet === "EGGETARIAN"
                  ? dish.vegType === "VEG" || dish.vegType === "EGG"
                  : true;

          const hasAllergenConflict = dish.allergens.some((allergen) =>
            user.allergens.some(
              (userAllergen) =>
                normalizeAllergen(userAllergen) === normalizeAllergen(allergen)
            )
          );

          return dietAllowed && !hasAllergenConflict;
        });

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  success: true,
                  restaurant: {
                    id: restaurant.id,
                    name: restaurant.name,
                    city: restaurant.city,
                    cuisine: restaurant.cuisine,
                    rating: restaurant.rating,
                    isOpen: restaurant.isOpen,
                  },
                  count: allowedDishes.length,
                  dishes: allowedDishes,
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (error) {
        console.error("MCP get_menu error:", error);

        return {
          isError: true,
          content: [
            { type: "text" as const, text: "Unable to retrieve restaurant menu." },
          ],
        };
      }
    }
  );


  server.registerTool(
    "view_cart",
    {
      description:
        "View the authenticated user's current shopping cart, including restaurant, dishes, quantities, and total amount.",
      inputSchema: {},
    },
    async () => {
      try {
        const cart = await prisma.cart.findUnique({
          where: { userId },
          include: {
            restaurant: {
              select: {
                id: true,
                name: true,
                isOpen: true,
              },
            },
            items: {
              include: {
                dish: {
                  select: {
                    id: true,
                    name: true,
                    price: true,
                    vegType: true,
                    allergens: true,
                    restaurantId: true,
                  },
                },
              },
            },
          },
        });

        if (!cart) {
          return {
            content: [
              {
                type: "text" as const,
                text: JSON.stringify({
                  success: true,
                  message: "Your cart is empty.",
                  cart: null,
                  totalItems: 0,
                  totalAmount: 0,
                }),
              },
            ],
          };
        }

        const totalItems = cart.items.reduce(
          (sum, item) => sum + item.quantity,
          0
        );

        const totalAmount = cart.items.reduce(
          (sum, item) => sum + item.quantity * item.dish.price,
          0
        );

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  success: true,
                  cart,
                  totalItems,
                  totalAmount: Number(totalAmount.toFixed(2)),
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (error) {
        console.error("MCP view_cart error:", error);

        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: "Unable to retrieve your cart.",
            },
          ],
        };
      }
    }
  );

 

  server.registerTool(
    "add_to_cart",
    {
      description:
        "Add a dish to the authenticated user's cart after validating dietary restrictions, allergens, restaurant availability, and cart ownership.",
      inputSchema: {
        dishId: z.string().trim().min(1),
        quantity: z.number().int().min(1).max(20).default(1),
      },
    },
    async ({ dishId, quantity }) => {
      try {
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: {
            diet: true,
            allergens: true,
          },
        });

        if (!user) {
          return {
            isError: true,
            content: [
              { type: "text" as const, text: "Authenticated user not found." },
            ],
          };
        }

        const dish = await prisma.dish.findUnique({
          where: { id: dishId },
          include: {
            restaurant: {
              select: {
                id: true,
                name: true,
                isOpen: true,
              },
            },
          },
        });

        if (!dish) {
          return {
            isError: true,
            content: [{ type: "text" as const, text: "Dish not found." }],
          };
        }

        if (!dish.restaurant.isOpen) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: "This restaurant is currently closed.",
              },
            ],
          };
        }

        const dietAllowed =
          user.diet === "VEG"
            ? dish.vegType === "VEG"
            : user.diet === "JAIN"
              ? dish.vegType === "VEG" && dish.jainFriendly
              : user.diet === "EGGETARIAN"
                ? dish.vegType === "VEG" || dish.vegType === "EGG"
                : true;

        if (!dietAllowed) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: "This dish does not match your dietary preferences.",
              },
            ],
          };
        }

        const normalizeAllergen = (value: string) =>
          value.trim().toLowerCase().replace(/[_-]/g, " ").replace(/s$/, "");

        const hasAllergenConflict = dish.allergens.some((allergen) =>
          user.allergens.some(
            (userAllergen) =>
              normalizeAllergen(userAllergen) === normalizeAllergen(allergen)
          )
        );

        if (hasAllergenConflict) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: "This dish contains an allergen from your profile.",
              },
            ],
          };
        }

        const existingCart = await prisma.cart.findUnique({
          where: { userId },
          include: { items: true },
        });

        if (
          existingCart?.restaurantId &&
          existingCart.restaurantId !== dish.restaurantId &&
          existingCart.items.length > 0
        ) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text:
                  "Your cart contains dishes from another restaurant. Clear it before adding dishes from this restaurant.",
              },
            ],
          };
        }

        const cart = await prisma.cart.upsert({
          where: { userId },
          create: {
            userId,
            restaurantId: dish.restaurantId,
            items: {
              create: {
                dishId: dish.id,
                quantity,
              },
            },
          },
          update: {
            restaurantId: dish.restaurantId,
            items: {
              upsert: {
                where: {
                  cartId_dishId: {
                    cartId: existingCart?.id ?? "",
                    dishId: dish.id,
                  },
                },
                create: {
                  dishId: dish.id,
                  quantity,
                },
                update: {
                  quantity: {
                    increment: quantity,
                  },
                },
              },
            },
          },
          include: {
            items: {
              include: {
                dish: true,
              },
            },
          },
        });

        const totalItems = cart.items.reduce(
          (sum, item) => sum + item.quantity,
          0
        );

        const totalAmount = cart.items.reduce(
          (sum, item) => sum + item.quantity * item.dish.price,
          0
        );

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  success: true,
                  message: "Dish added to cart.",
                  cart,
                  totalItems,
                  totalAmount: Number(totalAmount.toFixed(2)),
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (error) {
        console.error("MCP add_to_cart error:", error);

        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: "Unable to add the dish to your cart.",
            },
          ],
        };
      }
    }
  );


  server.registerTool(
    "preview_order",
    {
      description:
        "Preview the authenticated user's cart, calculate delivery estimates and totals, and generate a five-minute confirmation ID. Does not place the order.",
      inputSchema: {},
    },
    async () => {
      try {
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            diet: true,
            allergens: true,
            address: true,
            city: true,
            latitude: true,
            longitude: true,
            defaultBudget: true,
          },
        });

        if (!user) {
          return {
            isError: true,
            content: [{ type: "text" as const, text: "User not found." }],
          };
        }

        const cart = await prisma.cart.findUnique({
          where: { userId },
          include: {
            restaurant: true,
            items: {
              include: { dish: true },
            },
          },
        });

        if (!cart || cart.items.length === 0) {
          return {
            isError: true,
            content: [{ type: "text" as const, text: "Your cart is empty." }],
          };
        }

        if (!cart.restaurant || !cart.restaurantId) {
          return {
            isError: true,
            content: [
              { type: "text" as const, text: "Your cart has no valid restaurant." },
            ],
          };
        }

        if (!cart.restaurant.isOpen) {
          return {
            isError: true,
            content: [
              { type: "text" as const, text: "The restaurant is currently closed." },
            ],
          };
        }

        for (const item of cart.items) {
          const dish = item.dish;

          if (dish.restaurantId !== cart.restaurantId) {
            return {
              isError: true,
              content: [
                { type: "text" as const, text: "Invalid restaurant item in cart." },
              ],
            };
          }

          if (!isDietAllowed(user.diet, dish.vegType, dish.jainFriendly)) {
            return {
              isError: true,
              content: [
                {
                  type: "text" as const,
                  text: `Dietary restriction violation: ${dish.name}.`,
                },
              ],
            };
          }

          if (hasAllergenConflict(dish.allergens, user.allergens)) {
            return {
              isError: true,
              content: [
                {
                  type: "text" as const,
                  text: `Allergen restriction violation: ${dish.name}.`,
                },
              ],
            };
          }
        }

        const totalAmount = cart.items.reduce(
          (sum, item) => sum + item.quantity * item.dish.price,
          0
        );

        const totalItems = cart.items.reduce(
          (sum, item) => sum + item.quantity,
          0
        );

        const preparationMinutes = Math.max(
          ...cart.items.map((item) => item.dish.prepMinutes)
        );

        const estimatedMinutes = calculateEstimatedMinutes(
          cart.restaurant.lat,
          cart.restaurant.lng,
          user.latitude,
          user.longitude,
          user.city,
          preparationMinutes
        );

        const cartSnapshot = {
          userId: user.id,
          cartId: cart.id,
          restaurantId: cart.restaurantId,
          deliveryAddress: user.address,
          items: cart.items
            .map((item) => ({
              dishId: item.dishId,
              quantity: item.quantity,
              price: item.dish.price,
            }))
            .sort((a, b) => a.dishId.localeCompare(b.dishId)),
        };

        const cartHash = createHash("sha256")
          .update(JSON.stringify(cartSnapshot))
          .digest("hex");

        const expiresAt = new Date(
          Date.now() + CONFIRMATION_EXPIRY_MS
        );

        const confirmation = await prisma.orderConfirmation.create({
          data: {
            userId: user.id,
            cartHash,
            expiresAt,
          },
          select: {
            token: true,
            expiresAt: true,
          },
        });

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  success: true,
                  message:
                    "Order preview created. User approval is required before ordering.",
                  confirmationId: confirmation.token,
                  expiresAt: confirmation.expiresAt,
                  order: {
                    restaurant: {
                      id: cart.restaurant.id,
                      name: cart.restaurant.name,
                    },
                    items: cart.items.map((item) => ({
                      dishId: item.dishId,
                      name: item.dish.name,
                      quantity: item.quantity,
                      unitPrice: item.dish.price,
                      subtotal: Number(
                        (item.quantity * item.dish.price).toFixed(2)
                      ),
                    })),
                    totalItems,
                    preparationMinutes,
                    estimatedMinutes,
                    totalAmount: Number(totalAmount.toFixed(2)),
                    deliveryAddress: user.address,
                    city: user.city,
                    defaultBudget: user.defaultBudget,
                    requiresExtraConfirmation: totalAmount > 2000,
                  },
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (error) {
        console.error("MCP preview_order error:", error);

        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: "Unable to create order preview.",
            },
          ],
        };
      }
    }
  );


  server.registerTool(
    "place_order",
    {
      description:
        "Place an order using a valid confirmation ID returned by preview_order. Requires explicit additional confirmation for orders above ₹2,000.",
      inputSchema: {
        confirmationId: z.string().trim().min(1),
        extraConfirmation: z.boolean().optional().default(false),
      },
    },
    async ({ confirmationId, extraConfirmation }) => {
      try {
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            diet: true,
            allergens: true,
            address: true,
            city: true,
            latitude: true,
            longitude: true,
          },
        });

        if (!user) {
          return {
            isError: true,
            content: [
              { type: "text" as const, text: "Authenticated user not found." },
            ],
          };
        }

        // Verify that the confirmation belongs to this user.
        const confirmation = await prisma.orderConfirmation.findUnique({
          where: { token: confirmationId },
        });

        if (
          !confirmation ||
          confirmation.userId !== user.id ||
          confirmation.usedAt ||
          confirmation.expiresAt <= new Date()
        ) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: "Confirmation ID is invalid, expired, or already used.",
              },
            ],
          };
        }

        const cart = await prisma.cart.findUnique({
          where: { userId },
          include: {
            restaurant: true,
            items: {
              include: { dish: true },
            },
          },
        });

        if (!cart || cart.items.length === 0 || !cart.restaurant) {
          return {
            isError: true,
            content: [
              { type: "text" as const, text: "Your cart is empty or invalid." },
            ],
          };
        }

        if (!cart.restaurant.isOpen) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: "The restaurant is currently closed.",
              },
            ],
          };
        }

        // Revalidate every dish before placing the order.
        for (const item of cart.items) {
          const dish = item.dish;

          if (
            dish.restaurantId !== cart.restaurantId ||
            !isDietAllowed(user.diet, dish.vegType, dish.jainFriendly) ||
            hasAllergenConflict(dish.allergens, user.allergens)
          ) {
            return {
              isError: true,
              content: [
                {
                  type: "text" as const,
                  text: `Dietary or allergen restriction violation: ${dish.name}.`,
                },
              ],
            };
          }
        }

        // Recalculate the cart fingerprint.
        const cartSnapshot = {
          userId: user.id,
          cartId: cart.id,
          restaurantId: cart.restaurantId,
          deliveryAddress: user.address,
          items: cart.items
            .map((item) => ({
              dishId: item.dishId,
              quantity: item.quantity,
              price: item.dish.price,
            }))
            .sort((a, b) => a.dishId.localeCompare(b.dishId)),
        };

        const currentCartHash = createHash("sha256")
          .update(JSON.stringify(cartSnapshot))
          .digest("hex");

        if (currentCartHash !== confirmation.cartHash) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: "Your cart changed after preview. Please preview it again.",
              },
            ],
          };
        }

        const totalAmount = cart.items.reduce(
          (sum, item) => sum + item.quantity * item.dish.price,
          0
        );

        if (totalAmount > 2000 && !extraConfirmation) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text:
                  "Your order exceeds ₹2,000. Explicit additional confirmation is required.",
              },
            ],
          };
        }

        const totalItems = cart.items.reduce(
          (sum, item) => sum + item.quantity,
          0
        );

        const preparationMinutes = Math.max(
          ...cart.items.map((item) => item.dish.prepMinutes)
        );

        const estimatedMinutes = calculateEstimatedMinutes(
          cart.restaurant.lat,
          cart.restaurant.lng,
          user.latitude,
          user.longitude,
          user.city,
          preparationMinutes
        );

        // Atomically consume the confirmation, create the order,
        // and clear the cart.
        const order = await prisma.$transaction(async (tx) => {
          const updatedConfirmation = await tx.orderConfirmation.updateMany({
            where: {
              id: confirmation.id,
              userId: user.id,
              usedAt: null,
              expiresAt: { gt: new Date() },
            },
            data: {
              usedAt: new Date(),
            },
          });

          if (updatedConfirmation.count !== 1) {
            throw new Error("CONFIRMATION_ALREADY_USED");
          }

          const createdOrder = await tx.order.create({
            data: {
              userId: user.id,
              restaurantId: cart.restaurantId!,
              status: "PLACED",
              totalAmount,
              deliveryAddress: user.address,
              estimatedMinutes,
              items: {
                create: cart.items.map((item) => ({
                  dishId: item.dishId,
                  dishName: item.dish.name,
                  unitPrice: item.dish.price,
                  quantity: item.quantity,
                })),
              },
            },
            include: {
              items: true,
              restaurant: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          });

          await tx.cartItem.deleteMany({
            where: { cartId: cart.id },
          });

          await tx.cart.update({
            where: { id: cart.id },
            data: { restaurantId: null },
          });

          return createdOrder;
        });

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  success: true,
                  message: "Your order has been placed successfully.",
                  order: {
                    id: order.id,
                    status: order.status,
                    restaurant: order.restaurant,
                    items: order.items,
                    totalItems,
                    totalAmount: Number(totalAmount.toFixed(2)),
                    deliveryAddress: order.deliveryAddress,
                    estimatedMinutes: order.estimatedMinutes,
                    createdAt: order.createdAt,
                  },
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === "CONFIRMATION_ALREADY_USED"
        ) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: "This confirmation ID has already been used.",
              },
            ],
          };
        }

        console.error("MCP place_order error:", error);

        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: "Unable to place your order.",
            },
          ],
        };
      }
    }
  );


  server.registerTool(
    "track_order",
    {
      description:
        "Track an order belonging to the authenticated user. Returns its current status, restaurant, items, delivery address, and estimated delivery time.",
      inputSchema: {
        orderId: z.string().trim().min(1),
      },
    },
    async ({ orderId }) => {
      try {
        const order = await prisma.order.findFirst({
          where: {
            id: orderId,
            userId,
          },
          include: {
            restaurant: {
              select: {
                id: true,
                name: true,
                city: true,
              },
            },
            items: {
              select: {
                dishId: true,
                dishName: true,
                unitPrice: true,
                quantity: true,
              },
            },
          },
        });

        if (!order) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: "Order not found.",
              },
            ],
          };
        }

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  success: true,
                  message: "Order retrieved successfully.",
                  order: {
                    id: order.id,
                    status: order.status,
                    restaurant: order.restaurant,
                    items: order.items,
                    totalAmount: order.totalAmount,
                    deliveryAddress: order.deliveryAddress,
                    estimatedMinutes: order.estimatedMinutes,
                    createdAt: order.createdAt,
                    updatedAt: order.updatedAt,
                  },
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (error) {
        console.error("MCP track_order error:", error);

        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: "Unable to retrieve order status.",
            },
          ],
        };
      }
    }
  );


  server.registerTool(
    "cancel_order",
    {
      description:
        "Cancel an authenticated user's order if it has not progressed beyond PLACED or ACCEPTED status.",
      inputSchema: {
        orderId: z.string().trim().min(1),
      },
    },
    async ({ orderId }) => {
      try {
        const order = await prisma.order.findFirst({
          where: {
            id: orderId,
            userId,
          },
          select: {
            id: true,
            status: true,
          },
        });

        if (!order) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: "Order not found.",
              },
            ],
          };
        }

        if (
          order.status !== "PLACED" &&
          order.status !== "ACCEPTED"
        ) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: `This order cannot be cancelled because its status is ${order.status}.`,
              },
            ],
          };
        }

        // Update only if the status has not changed concurrently.
        const updated = await prisma.order.updateMany({
          where: {
            id: order.id,
            userId,
            status: order.status,
          },
          data: {
            status: "CANCELLED",
          },
        });

        if (updated.count !== 1) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text:
                  "Order status changed. Please retrieve the latest order status before cancelling.",
              },
            ],
          };
        }

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  success: true,
                  message: "Your order has been cancelled successfully.",
                  orderId: order.id,
                  previousStatus: order.status,
                  currentStatus: "CANCELLED",
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (error) {
        console.error("MCP cancel_order error:", error);

        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: "Unable to cancel your order.",
            },
          ],
        };
      }
    }
  );


  return server;
}
