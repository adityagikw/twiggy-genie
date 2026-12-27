
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/database.js";
import {
  authMiddleware,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware.js";

const router = Router();

const addToCartSchema = z.object({
  dishId: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(20).default(1),
});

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

// View authenticated user's cart
router.get(
  "/",
  authMiddleware,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const cart = await prisma.cart.findUnique({
        where: { userId: req.userId },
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
        return res.status(200).json({
          success: true,
          message: "Your cart is empty.",
          cart: null,
          totalItems: 0,
          totalAmount: 0,
        });
      }

      const totalItems = cart.items.reduce(
        (sum, item) => sum + item.quantity,
        0
      );

      const totalAmount = cart.items.reduce(
        (sum, item) => sum + item.quantity * item.dish.price,
        0
      );

      return res.status(200).json({
        success: true,
        cart,
        totalItems,
        totalAmount: Number(totalAmount.toFixed(2)),
      });
    } catch (error) {
      next(error);
    }
  }
);

// Add a dish to the authenticated user's cart
router.post(
  "/items",
  authMiddleware,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = addToCartSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid cart item.",
          errors: z.treeifyError(parsed.error),
        });
      }

      const { dishId, quantity } = parsed.data;

      const user = await prisma.user.findUnique({
        where: { id: req.userId },
        select: {
          diet: true,
          allergens: true,
        },
      });

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found.",
        });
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
        return res.status(404).json({
          success: false,
          message: "Dish not found.",
        });
      }

      if (!dish.restaurant.isOpen) {
        return res.status(400).json({
          success: false,
          message: "This restaurant is currently closed.",
        });
      }

      if (
        !isDietAllowed(
          user.diet,
          dish.vegType,
          dish.jainFriendly
        )
      ) {
        return res.status(403).json({
          success: false,
          message: "This dish does not match your dietary preferences.",
        });
      }

      if (hasAllergenConflict(dish.allergens, user.allergens)) {
        return res.status(403).json({
          success: false,
          message: "This dish contains an allergen from your profile.",
        });
      }

      const existingCart = await prisma.cart.findUnique({
        where: { userId: req.userId },
        include: { items: true },
      });

      if (
        existingCart?.restaurantId &&
        existingCart.restaurantId !== dish.restaurantId &&
        existingCart.items.length > 0
      ) {
        return res.status(409).json({
          success: false,
          message:
            "Your cart contains dishes from another restaurant. Clear it before adding dishes from this restaurant.",
        });
      }

      const cart = await prisma.cart.upsert({
        where: { userId: req.userId! },
        create: {
          userId: req.userId!,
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

      return res.status(200).json({
        success: true,
        message: "Dish added to cart.",
        cart,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Remove a dish from the authenticated user's cart
router.delete(
  "/items/:dishId",
  authMiddleware,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const dishIdParam = req.params.dishId;
      const dishId = Array.isArray(dishIdParam)
        ? dishIdParam[0]
        : dishIdParam;

      const cart = await prisma.cart.findUnique({
        where: { userId: req.userId },
      });

      if (!cart) {
        return res.status(404).json({
          success: false,
          message: "Cart not found.",
        });
      }

      const item = await prisma.cartItem.findUnique({
        where: {
          cartId_dishId: {
            cartId: cart.id,
            dishId,
          },
        },
      });

      if (!item) {
        return res.status(404).json({
          success: false,
          message: "Dish is not in your cart.",
        });
      }

      await prisma.cartItem.delete({
        where: { id: item.id },
      });

      const remainingItems = await prisma.cartItem.count({
        where: { cartId: cart.id },
      });

      if (remainingItems === 0) {
        await prisma.cart.update({
          where: { id: cart.id },
          data: { restaurantId: null },
        });
      }

      return res.status(200).json({
        success: true,
        message: "Dish removed from cart.",
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
