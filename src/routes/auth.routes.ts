import type { FastifyInstance } from "fastify";
import { changeOwnPassword, getAuthenticatedUser, loginUser, registerUser } from "../services/auth.service";
import { authenticate } from "../middleware/auth.middleware";
const registerSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["name", "email", "phone", "password"],
    properties: {
      name: { type: "string", minLength: 2, maxLength: 100 },
      email: { type: "string", format: "email", maxLength: 255 },
      phone: { type: "string", pattern: "^[0-9]{10,15}$" },
      password: { type: "string", minLength: 8, maxLength: 72 },
    },
  },
};

const loginSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["email", "password"],
    properties: {
      email: { type: "string", format: "email", maxLength: 255 },
      password: { type: "string", minLength: 8, maxLength: 72 },
    },
  },
};

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // Registration endpoint
  app.post(
    "/auth/register",
    { schema: registerSchema, config: { rateLimit: { max: 8, timeWindow: "1 minute" } } },
    async (request, reply) => {
      try {
        const user = await registerUser(
          request.body as {
            name: string;
            email: string;
            phone: string;
            password: string;
          },
        );

        return reply.code(201).send({
          status: "success",
          message: "Account registered successfully",
          data: user,
        });
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : "Registration failed";

        if (message === "Email or phone number is already registered" || (typeof error === "object" && error !== null && "code" in error && error.code === "23505")) {
          return reply.code(409).send({ status: "error", message: "Email or phone number is already registered" });
        }
        if (message === "Password must be at most 72 UTF-8 bytes") return reply.code(400).send({ status: "error", message });

        app.log.error(error);
        return reply.code(500).send({
          status: "error",
          message: "Registration failed",
        });
      }
    },
  );

  // Login endpoint
  app.post("/auth/login", { schema: loginSchema, config: { rateLimit: { max: 8, timeWindow: "1 minute" } } }, async (request, reply) => {
    try {
      const result = await loginUser(
        request.body as {
          email: string;
          password: string;
        },
      );
      

      return reply.code(200).send({
        status: "success",
        message: "Login successful",
        data: result,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Login failed";

      if (message === "Invalid email or password") {
        return reply.code(401).send({ status: "error", message });
      }

      if (message === "Account is inactive") {
        return reply.code(403).send({ status: "error", message });
      }

      app.log.error(error);
      return reply.code(500).send({
        status: "error",
        message: "Login failed",
      });
    }
  });
  // Get the currently authenticated user
  app.get("/auth/me", { preHandler: authenticate }, async (request, reply) => {
    try {
      const user = await getAuthenticatedUser(request.user!.id);
      if (!user) return reply.code(401).send({ status: "error", message: "Account is inactive or unavailable" });
      return reply.code(200).send({ status: "success", message: "Authenticated user retrieved successfully", data: user });
    } catch (error: unknown) {
      request.log.error(error, "Authenticated profile lookup failed");
      return reply.code(500).send({ status: "error", message: "Unable to retrieve authenticated profile" });
    }
  });
  app.patch("/auth/password", {
    preHandler: authenticate,
    config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
    schema: { body: { type: "object", additionalProperties: false, required: ["currentPassword", "newPassword"], properties: { currentPassword: { type: "string", minLength: 8, maxLength: 72 }, newPassword: { type: "string", minLength: 8, maxLength: 72 } } } },
  }, async (request, reply) => {
    try {
      const body = request.body as { currentPassword: string; newPassword: string };
      await changeOwnPassword(request.user!.id, body.currentPassword, body.newPassword);
      return reply.send({ status: "success", message: "Password updated" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to update password";
      return reply.code(message.includes("incorrect") ? 401 : message.includes("password") ? 400 : 500).send({ status: "error", message });
    }
  });
}
