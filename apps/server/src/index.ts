import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import authRoutes from "./routes/authRoutes.js";
import evalRoutes from "./routes/evalRoutes.js";
import restaurantRoutes from "./routes/restaurantRoutes.js";
import cartRoutes from "./routes/cartRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import mcpRoutes from "./routes/mcpRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";

const app = express();
const PORT = Number(process.env.PORT) || 4000;

app.use(helmet());
app.use(cors());
app.use(express.json());

// Health check
app.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Twiggy Genie API is running.",
    timestamp: new Date().toISOString(),
  });
});

// Authentication routes
app.use("/api/auth", authRoutes);
app.use("/api/eval", evalRoutes);
app.use("/api/restaurants", restaurantRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/orders", orderRoutes);
app.use("/mcp", mcpRoutes);
app.use("/api/chat", chatRoutes);
// Global error handler
app.use(
  (
    error: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error("API Error:", error.message);

    res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
);

app.listen(PORT, () => {
  console.log(`Twiggy Genie API running at http://localhost:${PORT}`);
});
