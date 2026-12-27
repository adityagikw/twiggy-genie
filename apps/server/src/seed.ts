import "dotenv/config";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { prisma } from "./config/database.js";

type RestaurantInput = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
};

type DishInput = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
};

async function main() {
  const datasetDir = resolve("dataset/twiggy_genie_v1");

  const restaurants: RestaurantInput[] = JSON.parse(
    await readFile(resolve(datasetDir, "restaurants.json"), "utf8")
  );

  const dishes: DishInput[] = JSON.parse(
    await readFile(resolve(datasetDir, "dishes.json"), "utf8")
  );

  console.log(`Found ${restaurants.length} restaurants.`);
  console.log(`Found ${dishes.length} dishes.`);

  const restaurantResult = await prisma.restaurant.createMany({
    data: restaurants.map((restaurant) => ({
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: restaurant.description,
      lat: restaurant.lat,
      lng: restaurant.lng,
      rating: restaurant.rating,
      openHours: restaurant.open_hours,
      isOpen: restaurant.is_open,
      priceBand: restaurant.price_band,
    })),
    skipDuplicates: true,
  });

  console.log(`Restaurants inserted: ${restaurantResult.count}`);

  const dishResult = await prisma.dish.createMany({
    data: dishes.map((dish) => ({
      id: dish.id,
      restaurantId: dish.restaurant_id,
      name: dish.name,
      vegType:
        dish.veg_type === "veg"
          ? "VEG"
          : dish.veg_type === "egg"
            ? "EGG"
            : "NONVEG",
      jainFriendly: dish.jain_friendly,
      spiceLevel: dish.spice_level,
      allergens: dish.allergens ?? [],
      price: dish.price,
      prepMinutes: dish.prep_minutes,
      rating: dish.rating,
    })),
    skipDuplicates: true,
  });

  console.log(`Dishes inserted: ${dishResult.count}`);
  console.log("Dataset seeding completed.");
}

main()
  .catch((error) => {
    console.error("Dataset seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
