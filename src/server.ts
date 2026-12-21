// import Fastify, {
//   type FastifyInstance,
//   type FastifyReply,
//   type FastifyRequest,
// } from "fastify";

// import helmet from "@fastify/helmet";
// import rateLimit from "@fastify/rate-limit";
// import cors from "@fastify/cors";
// import rawBody from "fastify-raw-body";

// import { pool } from "./db";

// import { productRoutes } from "./routes/product.routes";
// import { bundleRoutes } from "./routes/bundle.routes";
// import { authRoutes } from "./routes/auth.routes";
// import { inventoryRoutes } from "./routes/inventory.routes";
// import { darkStoreRoutes } from "./routes/darkstore.routes";
// import { orderRoutes } from "./routes/order.routes";
// import { deliveryPartnerRoutes } from "./routes/deliveryPartner.routes";
// import { deliveryManagementRoutes } from "./routes/deliveryManagement.routes";
// import { trackingRoutes } from "./routes/tracking.routes";
// import { geolocationRoutes } from "./routes/geolocation.routes";
// import { orderLifecycleRoutes } from "./routes/orderLifecycle.routes";
// import { notificationRoutes } from "./routes/notification.routes";
// import { adminRoutes } from "./routes/admin.routes";
// import { auditLogRoutes } from "./routes/auditLog.routes";

// interface HealthResponse {
//   status: "ok";
//   message: string;
//   timestamp: string;
// }

// async function registerRoutes(app: FastifyInstance): Promise<void> {
//   app.get(
//     "/health",
//     async (
//       _request: FastifyRequest,
//       reply: FastifyReply,
//     ): Promise<HealthResponse> => {
//       return reply.code(200).send({
//         status: "ok",
//         message: "Cold Fever OTC API is running",
//         timestamp: new Date().toISOString(),
//       });
//     },
//   );

//   app.get("/health/db", async (_request, reply) => {
//     try {
//       await pool.query("SELECT 1");

//       return reply.code(200).send({
//         status: "ok",
//         message: "PostgreSQL connection is healthy",
//       });
//     } catch (error: unknown) {
//       app.log.error(error);

//       return reply.code(503).send({
//         status: "error",
//         message: "Database connection failed",
//       });
//     }
//   });

//   await app.register(productRoutes);
//   await app.register(bundleRoutes);
//   await app.register(authRoutes);
//   await app.register(inventoryRoutes);
//   await app.register(darkStoreRoutes);
//   await app.register(orderRoutes);
//   await app.register(deliveryPartnerRoutes);
//   await app.register(deliveryManagementRoutes);
//   await app.register(trackingRoutes);
//   await app.register(geolocationRoutes);
//   await app.register(rawBody, {
//     field: "rawBody",
//     global: false,
//     encoding: "utf8",
//     runFirst: true,
//   });
//   await app.register(orderLifecycleRoutes);
//   await app.register(notificationRoutes);
//   await app.register(adminRoutes);
//   await app.register(auditLogRoutes);


// } 

// async function buildServer(): Promise<FastifyInstance> {
//   const app = Fastify({
//     logger: true,
//     bodyLimit: 1024 * 1024,
//     trustProxy: process.env.TRUST_PROXY === "true",
//   });

//   app.decorateRequest("user", null);

//   await app.register(helmet);

//   await app.register(cors, {
//     origin: process.env.FRONTEND_URL
//       ? process.env.FRONTEND_URL.split(",").map((value) => value.trim())
//       : false,
//     methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
//     allowedHeaders: ["Content-Type", "Authorization"],
//   });

//   await app.register(rateLimit, {
//     max: 100,
//     timeWindow: "1 minute",
//   });

//   await registerRoutes(app);

//   return app;
// }

// async function startServer(): Promise<void> {
//   const app = await buildServer();

//   const port = Number(process.env.PORT ?? 3000);
//   const host = process.env.HOST ?? "127.0.0.1";

//   try {
//     await app.listen({ port, host });
//   } catch (error: unknown) {
//     app.log.error(error);
//     await app.close();
//     process.exitCode = 1;
//   }
// }

// void startServer();

import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";

import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import cors from "@fastify/cors";
import rawBody from "fastify-raw-body";

import { pool } from "./db";

import { productRoutes } from "./routes/product.routes";
import { bundleRoutes } from "./routes/bundle.routes";
import { authRoutes } from "./routes/auth.routes";
import { inventoryRoutes } from "./routes/inventory.routes";
import { darkStoreRoutes } from "./routes/darkstore.routes";
import { orderRoutes } from "./routes/order.routes";
import { deliveryPartnerRoutes } from "./routes/deliveryPartner.routes";
import { deliveryManagementRoutes } from "./routes/deliveryManagement.routes";
import { trackingRoutes } from "./routes/tracking.routes";
import { geolocationRoutes } from "./routes/geolocation.routes";
import { orderLifecycleRoutes } from "./routes/orderLifecycle.routes";
import { notificationRoutes } from "./routes/notification.routes";
import { adminRoutes } from "./routes/admin.routes";
import { auditLogRoutes } from "./routes/auditLog.routes";
import { paymentRoutes } from "./routes/payment.routes";
import { analystRoutes } from "./routes/analyst.routes";
import { validateEnvironment } from "./config/env";
interface HealthResponse {
  status: "ok";
  message: string;
  timestamp: string;
}

interface BuildServerOptions {
  logger?: boolean;
}

async function registerRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/health",
    async (
      _request: FastifyRequest,
      reply: FastifyReply,
    ): Promise<HealthResponse> => {
      return reply.code(200).send({
        status: "ok",
        message: "Cold Fever OTC API is running",
        timestamp: new Date().toISOString(),
      });
    },
  );

  app.get("/health/db", async (_request, reply) => {
    try {
      await pool.query("SELECT 1");

      return reply.code(200).send({
        status: "ok",
        message: "PostgreSQL connection is healthy",
      });
    } catch (error: unknown) {
      app.log.error(error);

      return reply.code(503).send({
        status: "error",
        message: "Database connection failed",
      });
    }
  });

  await app.register(productRoutes);
  await app.register(bundleRoutes);
  await app.register(authRoutes);
  await app.register(inventoryRoutes);
  await app.register(darkStoreRoutes);
  await app.register(orderRoutes);
  await app.register(deliveryPartnerRoutes);
  await app.register(deliveryManagementRoutes);
  await app.register(trackingRoutes);
  await app.register(geolocationRoutes);
  await app.register(paymentRoutes);
  await app.register(rawBody, {
    field: "rawBody",
    global: false,
    encoding: "utf8",
    runFirst: true,
  });

  await app.register(orderLifecycleRoutes);
  await app.register(notificationRoutes);
  await app.register(adminRoutes);
  await app.register(auditLogRoutes);
  await app.register(analystRoutes);
}

export async function buildServer(
  options: BuildServerOptions = {},
): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? true,
    bodyLimit: 1024 * 1024,
    trustProxy: process.env.TRUST_PROXY === "true",
  });

  app.setNotFoundHandler((_request, reply) => reply.code(404).send({
    status: "error",
    message: "Route not found",
  }));
  app.setErrorHandler((error, request, reply) => {
    const details = error && typeof error === "object" ? error as { statusCode?: number; validation?: unknown } : {};
    if (details.validation) {
      return reply.code(400).send({ status: "error", message: "Request validation failed" });
    }
    const statusCode = details.statusCode && details.statusCode >= 400 && details.statusCode < 500
      ? details.statusCode : 500;
    if (statusCode === 500) request.log.error({ err: error }, "Unhandled request error");
    return reply.code(statusCode).send({
      status: "error",
      message: statusCode === 500 ? "Internal server error" : error instanceof Error ? error.message : "Request failed",
    });
  });

  app.decorateRequest("user", null);

  await app.register(helmet);

  const allowedOrigins = process.env.FRONTEND_URL
    ? process.env.FRONTEND_URL.split(",")
        .map((value) => value.trim())
        .filter(Boolean)
        .map((value) => new URL(value).origin)
    : [];

  await app.register(cors, {
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }

      const isAllowed =
        allowedOrigins.includes(origin) ||
        /^https:\/\/[a-z0-9-]+\.cold-fever-otc\.pages\.dev$/i.test(origin) ||
        origin === "https://cold-fever-otc.pages.dev" ||
        origin === "http://localhost:5173" ||
        origin === "http://127.0.0.1:5173";

      callback(null, isAllowed);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key"],
  });
  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute",
  });

  await registerRoutes(app);

  await app.ready();

  return app;
}

async function startServer(): Promise<void> {
  try {
    validateEnvironment();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Invalid environment configuration");
    process.exitCode = 1;
    return;
  }

  const app = await buildServer();

  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? "0.0.0.0";

  try {
    await app.listen({ port, host });
    app.log.info(`Cold Fever OTC API running at http://${host}:${port}`);
    let closing = false;
    const shutdown = async (signal: string) => {
      if (closing) return;
      closing = true;
      app.log.info(`Received ${signal}; closing server`);
      await app.close();
      await pool.end();
    };
    process.once("SIGINT", () => { void shutdown("SIGINT"); });
    process.once("SIGTERM", () => { void shutdown("SIGTERM"); });
  } catch (error: unknown) {
    app.log.error(error);
    await app.close();
    process.exitCode = 1;
  }
}

// Start listening only when this file is executed directly.
// Importing buildServer() from tests will not start another server.
if (require.main === module) {
  void startServer();
}
