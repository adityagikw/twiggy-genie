import {
  authMiddleware,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware.js";

import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { hashPassword, verifyPassword, createToken } from "../services/auth.js";

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(128),
  city: z.string().trim().min(2),
  address: z.string().trim().min(5),
  diet: z.enum(["VEG", "NON_VEG", "JAIN", "EGGETARIAN"]).default("VEG"),
  allergens: z.array(z.string().trim().min(1)).default([]),
  defaultBudget: z.number().int().min(1).max(100000).default(500),
});

const loginSchema = z.object({
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  password: z.string().min(1),
});

// Register
router.post("/register", async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid registration details.",
        errors: z.treeifyError(parsed.error),
      });
    }

    const data = parsed.data;

    const existingUser = await prisma.user.findUnique({
      where: { email: data.email },
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists.",
      });
    }

    const passwordHash = await hashPassword(data.password);

    const user = await prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        passwordHash,
        city: data.city,
        address: data.address,
        diet: data.diet,
        allergens: data.allergens,
        defaultBudget: data.defaultBudget,
      },
      select: {
        id: true,
        name: true,
        email: true,
        city: true,
        address: true,
        diet: true,
        allergens: true,
        defaultBudget: true,
      },
    });

    const token = createToken(user.id);

    return res.status(201).json({
      success: true,
      message: "Account created successfully.",
      token,
      user,
    });
  } catch (error) {
    next(error);
  }
});

// Login
router.post("/login", async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid login details.",
        errors: z.treeifyError(parsed.error),
      });
    }

    const { email, password } = parsed.data;

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const token = createToken(user.id);

    return res.status(200).json({
      success: true,
      message: "Login successful.",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        city: user.city,
        address: user.address,
        diet: user.diet,
        allergens: user.allergens,
        defaultBudget: user.defaultBudget,
      },
    });
  } catch (error) {
    next(error);
  }
});

// Get the currently authenticated user's profile
router.get(
  "/me",
  authMiddleware,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.userId) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      const user = await prisma.user.findUnique({
        where: { id: req.userId },
        select: {
          id: true,
          name: true,
          city: true,
          address: true,
          diet: true,
          allergens: true,
          defaultBudget: true,
        },
      });

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found.",
        });
      }

      return res.status(200).json({
        success: true,
        user,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
