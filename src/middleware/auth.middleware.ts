import type { FastifyReply, FastifyRequest } from "fastify";
import jwt from "jsonwebtoken";
import { pool } from "../db";

export type UserRole =
  | "customer"
  | "admin"
  | "pharmacist"
  | "delivery_partner"
  | "analyst";

export type AnalystPermission = "catalog" | "inventory" | "imports" | "reports";

export interface AuthenticatedUser {
  id: string;
  role: UserRole;
}

declare module "fastify" {
  interface FastifyRequest {
    user: AuthenticatedUser | null;
  }
}

const allowedRoles: UserRole[] = [
  "customer",
  "admin",
  "pharmacist",
  "delivery_partner",
  "analyst",
];

export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const authHeader = request.headers.authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    reply.code(401).send({
      status: "error",
      message: "Authentication token is required",
    });
    return;
  }

  const jwtSecret = process.env.JWT_SECRET;

  if (!jwtSecret) {
    request.log.error("JWT_SECRET is not configured");
    reply.code(500).send({
      status: "error",
      message: "Authentication configuration error",
    });
    return;
  }

  try {
    const decoded = jwt.verify(authHeader.slice(7), jwtSecret);

    if (
      typeof decoded === "string" ||
      typeof decoded.sub !== "string" ||
      typeof decoded.role !== "string" ||
      !allowedRoles.includes(decoded.role as UserRole)
    ) {
      reply.code(401).send({
        status: "error",
        message: "Invalid authentication token",
      });
      return;
    }

    request.user = {
      id: decoded.sub,
      role: decoded.role as UserRole,
    };
  } catch {
    reply.code(401).send({
      status: "error",
      message: "Invalid or expired authentication token",
    });
  }
}

export function authorizeRoles(...roles: UserRole[]) {
  return async (
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> => {
    if (!request.user) {
      reply.code(401).send({
        status: "error",
        message: "Authentication required",
      });
      return;
    }

    if (!roles.includes(request.user.role)) {
      reply.code(403).send({
        status: "error",
        message: "You do not have permission to access this resource",
      });
    }
  };
}

export function authorizeAnalystPermission(permission: AnalystPermission) {
  return async (
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> => {
    if (!request.user || request.user.role !== "analyst") {
      reply.code(403).send({
        status: "error",
        message: "Analyst access required",
      });
      return;
    }

    try {
      const result = await pool.query(
        `SELECT analyst_permissions
         FROM users
         WHERE id = $1::uuid
           AND role = 'analyst'
           AND is_active = true`,
        [request.user.id],
      );

      if (!result.rowCount) {
        reply.code(403).send({
          status: "error",
          message: "Analyst account is inactive or unavailable",
        });
        return;
      }

      const permissions = result.rows[0].analyst_permissions;

      if (permissions?.[permission] !== true) {
        reply.code(403).send({
          status: "error",
          message: `Analyst permission denied: ${permission}`,
        });
      }
    } catch (error) {
      request.log.error(error, "Analyst permission check failed");
      reply.code(500).send({
        status: "error",
        message: "Unable to verify analyst permissions",
      });
    }
  };
}
