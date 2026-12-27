
import { Router } from "express";
import { createHash } from "node:crypto";
import { prisma } from "../config/database.js";
import {
  authMiddleware,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware.js";

const router = Router();

const CONFIRMATION_EXPIRY_MS = 5 * 60 * 1000;

// Approximate city-center coordinates for delivery estimates.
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

// Calculate straight-line distance using the Haversine formula.
function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const earthRadiusKm = 6371;

  const toRadians = (degrees: number) =>
    (degrees * Math.PI) / 180;

  const latitudeDifference = toRadians(lat2 - lat1);
  const longitudeDifference = toRadians(lng2 - lng1);

  const a =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(longitudeDifference / 2) ** 2;

  const centralAngle =
    2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return earthRadiusKm * centralAngle;
}

// Estimate preparation plus travel time.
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
    throw new Error(
      `Delivery coordinates are unavailable for ${customerCity}.`
    );
  }

   const distanceKm = calculateDistanceKm(
    restaurantLat,
    restaurantLng,
    destination.lat,
    destination.lng
  );

  const averageSpeedKmh = 25;

  const travelMinutes = Math.ceil(
    (distanceKm / averageSpeedKmh) * 60
  );

  return preparationMinutes + travelMinutes;
}



function normalizeAllergen(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[_-]/g, " ")
    .replace(/s$/, "");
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

// Generate an order preview and confirmation ID
router.post(
  "/preview",
  authMiddleware,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.userId },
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
        return res.status(404).json({
          success: false,
          message: "User not found.",
        });
      }

      const cart = await prisma.cart.findUnique({
        where: { userId: user.id },
        include: {
          restaurant: true,
          items: {
            include: {
              dish: true,
            },
          },
        },
      });

      if (!cart || cart.items.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Your cart is empty.",
        });
      }

      if (!cart.restaurant || !cart.restaurantId) {
        return res.status(400).json({
          success: false,
          message: "Your cart has no valid restaurant.",
        });
      }

      if (!cart.restaurant.isOpen) {
        return res.status(400).json({
          success: false,
          message: "The restaurant is currently closed.",
        });
      }

      // Revalidate every dish before creating a confirmation.
      for (const item of cart.items) {
        const dish = item.dish;

        if (dish.restaurantId !== cart.restaurantId) {
          return res.status(400).json({
            success: false,
            message: "Your cart contains an invalid restaurant item.",
          });
        }

        if (!isDietAllowed(user.diet, dish.vegType, dish.jainFriendly)) {
          return res.status(403).json({
            success: false,
            message: `Dietary restriction violation: ${dish.name}.`,
          });
        }

        if (hasAllergenConflict(dish.allergens, user.allergens)) {
          return res.status(403).json({
            success: false,
            message: `Allergen restriction violation: ${dish.name}.`,
          });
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

      // Create a deterministic fingerprint of the cart.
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

      return res.status(200).json({
        success: true,
        message: "Order preview created. Approval is required before ordering.",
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
      });
    } catch (error) {
      next(error);
    }
  }
);

// Place an order after validating the confirmation ID.
router.post(
  "/place",
  authMiddleware,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const confirmationId = req.body?.confirmationId;
      const extraConfirmation = req.body?.extraConfirmation === true;

      if (
        typeof confirmationId !== "string" ||
        confirmationId.trim().length === 0
      ) {
        return res.status(400).json({
          success: false,
          message: "A valid confirmation ID is required.",
        });
      }

      const user = await prisma.user.findUnique({
        where: { id: req.userId },
        select: {
          id: true,
          diet: true,
          allergens: true,
          address: true,
          city:true,
          latitude: true,
longitude: true,
        },
      });

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found.",
        });
      }

      const confirmation = await prisma.orderConfirmation.findUnique({
        where: { token: confirmationId },
      });

      if (
        !confirmation ||
        confirmation.userId !== user.id ||
        confirmation.usedAt ||
        confirmation.expiresAt <= new Date()
      ) {
        return res.status(400).json({
          success: false,
          message: "Confirmation ID is invalid, expired, or already used.",
        });
      }

      const cart = await prisma.cart.findUnique({
        where: { userId: user.id },
        include: {
          restaurant: true,
          items: {
            include: {
              dish: true,
            },
          },
        },
      });

      if (!cart || cart.items.length === 0 || !cart.restaurant) {
        return res.status(400).json({
          success: false,
          message: "Your cart is empty or invalid.",
        });
      }

      if (!cart.restaurant.isOpen) {
        return res.status(400).json({
          success: false,
          message: "The restaurant is currently closed.",
        });
      }

      for (const item of cart.items) {
        if (
          item.dish.restaurantId !== cart.restaurantId ||
          !isDietAllowed(
            user.diet,
            item.dish.vegType,
            item.dish.jainFriendly
          ) ||
          hasAllergenConflict(item.dish.allergens, user.allergens)
        ) {
          return res.status(403).json({
            success: false,
            message: `Dietary or allergen restriction violation: ${item.dish.name}.`,
          });
        }
      }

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
        return res.status(409).json({
          success: false,
          message: "Your cart changed after preview. Please preview it again.",
        });
      }

      const totalAmount = cart.items.reduce(
        (sum, item) => sum + item.quantity * item.dish.price,
        0
      );

      if (totalAmount > 2000 && !extraConfirmation) {
        return res.status(400).json({
          success: false,
          requiresExtraConfirmation: true,
          message: "Your order exceeds ₹2,000. Explicit additional confirmation is required.",
        });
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

      return res.status(201).json({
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
          createdAt: order.createdAt,
        },
      });
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "CONFIRMATION_ALREADY_USED"
      ) {
        return res.status(409).json({
          success: false,
          message: "This confirmation ID has already been used.",
        });
      }

      next(error);
    }
  }
);

// Track an order belonging to the authenticated user.
router.get(
  "/:orderId",
  authMiddleware,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const orderId = String(req.params.orderId);

      const order = await prisma.order.findFirst({
        where: {
          id: orderId,
          userId: req.userId,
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
        return res.status(404).json({
          success: false,
          message: "Order not found.",
        });
      }

      return res.status(200).json({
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
      });
    } catch (error) {
      next(error);
    }
  }
);

// Simulate the next stage of an order's lifecycle.
router.post(
  "/:orderId/simulate",
  authMiddleware,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const orderId = String(req.params.orderId);

      const order = await prisma.order.findFirst({
        where: {
          id: orderId,
          userId: req.userId,
        },
        select: {
          id: true,
          status: true,
        },
      });

      if (!order) {
        return res.status(404).json({
          success: false,
          message: "Order not found.",
        });
      }

      const nextStatus: Record<string, string> = {
        PLACED: "ACCEPTED",
        ACCEPTED: "PREPARING",
        PREPARING: "OUT_FOR_DELIVERY",
        OUT_FOR_DELIVERY: "DELIVERED",
      };

      const newStatus = nextStatus[order.status];

      if (!newStatus) {
        return res.status(400).json({
          success: false,
          message: `Order cannot advance from ${order.status}.`,
        });
      }

      const updated = await prisma.order.updateMany({
        where: {
          id: order.id,
          userId: req.userId,
          status: order.status,
        },
        data: {
          status: newStatus as
            | "ACCEPTED"
            | "PREPARING"
            | "OUT_FOR_DELIVERY"
            | "DELIVERED",
        },
      });

      if (updated.count !== 1) {
        return res.status(409).json({
          success: false,
          message: "Order status changed. Please retrieve the latest status.",
        });
      }

      return res.status(200).json({
        success: true,
        message: "Order status updated successfully.",
        previousStatus: order.status,
        currentStatus: newStatus,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
