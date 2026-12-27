
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/database.js";
import {
  authMiddleware,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware.js";

const router = Router();

const searchSchema = z.object({
  city: z.string().optional(),
  cuisine: z.string().optional(),
  vegOnly: z.enum(["true", "false"]).optional(),
  maxPrice: z.coerce.number().positive().optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
});

// Search restaurants
router.get(
  "/",
  authMiddleware,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = searchSchema.safeParse(req.query);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid restaurant search filters.",
          errors: z.treeifyError(parsed.error),
        });
      }

      const filters = parsed.data;

      const user = await prisma.user.findUnique({
        where: { id: req.userId },
        select: { city: true },
      });

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found.",
        });
      }

      const restaurants = await prisma.restaurant.findMany({
        where: {
          city: {
            equals: filters.city ?? user.city,
            mode: "insensitive",
          },
          ...(filters.cuisine
            ? {
                cuisine: {
                  contains: filters.cuisine,
                  mode: "insensitive" as const,
                },
              }
            : {}),
          ...(filters.minRating !== undefined
            ? { rating: { gte: filters.minRating } }
            : {}),
          ...(filters.vegOnly === "true"
            ? {
                dishes: {
                  some: {
                    vegType: "VEG",
                    ...(filters.maxPrice !== undefined
                      ? { price: { lte: filters.maxPrice } }
                      : {}),
                  },
                },
              }
            : filters.maxPrice !== undefined
              ? {
                  dishes: {
                    some: {
                      price: { lte: filters.maxPrice },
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

      return res.status(200).json({
        success: true,
        count: restaurants.length,
        restaurants,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get a restaurant's menu with user dietary and allergen restrictions
router.get(
  "/:restaurantId/menu",
  authMiddleware,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const restaurantIdParam = req.params.restaurantId;
      const restaurantId = Array.isArray(restaurantIdParam)
        ? restaurantIdParam[0]
        : restaurantIdParam;

      if (!restaurantId) {
        return res.status(400).json({
          success: false,
          message: "Restaurant ID is required.",
        });
      }

      const restaurant = await prisma.restaurant.findUnique({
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
      });

      if (!restaurant) {
        return res.status(404).json({
          success: false,
          message: "Restaurant not found.",
        });
      }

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

      const allowedDishes = restaurant.dishes.filter((dish) => {
        const dietAllowed =
          user.diet === "VEG"
            ? dish.vegType === "VEG"
            : user.diet === "JAIN"
              ? dish.vegType === "VEG" && dish.jainFriendly
              : user.diet === "EGGETARIAN"
                ? dish.vegType === "VEG" || dish.vegType === "EGG"
                : true;

        const normalizeAllergen = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[_-]/g, " ")
    .replace(/s$/, "");

const hasAllergen = dish.allergens.some((allergen) =>
  user.allergens.some(
    (userAllergen) =>
      normalizeAllergen(userAllergen) === normalizeAllergen(allergen)
  )
);

        return dietAllowed && !hasAllergen;
      });

      return res.status(200).json({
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
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
