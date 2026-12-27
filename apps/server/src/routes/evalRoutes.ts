
import { Router } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { createToken, hashPassword } from "../services/auth.js";

const router = Router();

const CITY_COORDINATES: Record<
  string,
  { latitude: number; longitude: number }
> = {
  Bengaluru: { latitude: 12.9716, longitude: 77.5946 },
  Mumbai: { latitude: 19.076, longitude: 72.8777 },
  Delhi: { latitude: 28.6139, longitude: 77.209 },
  Hyderabad: { latitude: 17.385, longitude: 78.4867 },
  Chennai: { latitude: 13.0827, longitude: 80.2707 },
  Pune: { latitude: 18.5204, longitude: 73.8567 },
};

const evalTokenSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string().trim().min(1)).default([]),
  city: z.string().trim().min(2).max(100),
  budget: z.number().int().min(1).max(100000),
});

const dietMapping = {
  veg: "VEG",
  jain: "JAIN",
  eggetarian: "EGGETARIAN",
  nonveg: "NON_VEG",
} as const;

router.post("/token", async (req, res, next) => {
  try {
    const parsed = evalTokenSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid evaluation profile.",
        errors: z.treeifyError(parsed.error),
      });
    }

    const profile = parsed.data;

    const cityCoordinates = Object.entries(CITY_COORDINATES).find(
  ([city]) => city.toLowerCase() === profile.city.toLowerCase()
)?.[1];

    const password = randomBytes(32).toString("hex");
    const passwordHash = await hashPassword(password);

    const user = await prisma.user.create({
      data: {
        name: "Twiggy Evaluation User",
        email: `eval-${randomUUID()}@twiggy.local`,
        passwordHash,
        city: profile.city,
        address: `Delivery area, ${profile.city}`,
        latitude: cityCoordinates?.latitude,
        longitude: cityCoordinates?.longitude,
        diet: dietMapping[profile.diet],
        allergens: profile.allergens,
        defaultBudget: profile.budget,
      },
      select: {
        id: true,
      },
    });

    const token = createToken(user.id);

    return res.status(201).json({ token });
  } catch (error) {
    next(error);
  }
});

export default router;
