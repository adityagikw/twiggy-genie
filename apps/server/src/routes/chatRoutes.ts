
import { Router } from "express";
import {
  authMiddleware,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware.js";
import {
  runGeminiChat,
  type ChatHistoryMessage,
} from "../agent/chat.js";

const router = Router();

router.post(
  "/",
  authMiddleware,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { message, history } = req.body ?? {};

      if (
        typeof message !== "string" ||
        !message.trim() ||
        message.length > 4000
      ) {
        res.status(400).json({
          success: false,
          message: "A valid message is required (maximum 4000 characters).",
        });
        return;
      }

      const safeHistory: ChatHistoryMessage[] = Array.isArray(history)
        ? history
            .filter(
              (item: unknown): item is { role: string; text: string } =>
                typeof item === "object" &&
                item !== null &&
                "role" in item &&
                "text" in item &&
                typeof item.role === "string" &&
                typeof item.text === "string" &&
                (item.role === "user" || item.role === "model"),
            )
            .slice(-12)
            .map((item) => ({
              role: item.role as "user" | "model",
              text: item.text.slice(0, 4000),
            }))
        : [];

      const token = req.headers.authorization?.slice(7);

      if (!token) {
        res.status(401).json({
          success: false,
          message: "Authentication token is required.",
        });
        return;
      }

      if (!req.userId) {
  res.status(401).json({
    success: false,
    message: "Authenticated user could not be identified.",
  });
  return;
}

const result = await runGeminiChat(
  token,
  req.userId,
  message.trim(),
  safeHistory,
);

      res.json(result);
    } catch (error) {
      console.error(
        "Chat API error:",
        error instanceof Error ? error.message : "Unknown error",
      );

      res.status(500).json({
        success: false,
        message: "Unable to process your message. Please try again.",
      });
    }
  },
);

export default router;
