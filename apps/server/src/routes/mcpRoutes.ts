
import { Router } from "express";
import {
  StreamableHTTPServerTransport,
} from "@modelcontextprotocol/sdk/server/streamableHttp.js";

import {
  authMiddleware,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware.js";

import { createMcpServer } from "../mcp/server.js";

const router = Router();

router.all(
  "/",
  authMiddleware,
  async (req: AuthenticatedRequest, res, next) => {
    if (!req.userId) {
  res.status(401).json({
    success: false,
    message: "Authentication is required.",
  });
  return;
}

const server = createMcpServer(req.userId);

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on("close", () => {
      void transport.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      next(error);
    }
  }
);

export default router;
