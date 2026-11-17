import type { FastifyReply, FastifyRequest } from "fastify";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { pool } from "../db";

export type UserRole = "customer" | "admin" | "pharmacist" | "delivery_partner" | "analyst";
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
    return reply.code(401).send({
      status: "error",
      message: "Authentication token is required",
    });
  }

  const token = authHeader.slice(7).trim();
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    request.log.error("JWT_SECRET is not configured");

    return reply.code(500).send({
      status: "error",
      message: "Authentication configuration error",
    });
  }

  try {
    const decoded = jwt.verify(token, secret, {
      algorithms: ["HS256"],
    }) as JwtPayload;

    if (
      !decoded.sub ||
      typeof decoded.sub !== "string" ||
      typeof decoded.role !== "string" ||
      !allowedRoles.includes(decoded.role as UserRole) ||
      typeof decoded.exp !== "number" ||
      decoded.exp <= Math.floor(Date.now() / 1000)
    ) {
      return reply.code(401).send({
        status: "error",
        message: "Invalid authentication token",
      });
    }

    request.user = {
      id: decoded.sub,
      role: decoded.role as UserRole,
    };
  } catch {
    return reply.code(401).send({
      status: "error",
      message: "Invalid or expired authentication token",
    });
  }
}

/** Check analyst entitlements against the current DB record on every request. */
export function authorizeAnalystPermission(permission: AnalystPermission) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!request.user || request.user.role !== "analyst") {
      return reply.code(403).send({ status: "error", message: "Analyst access required" });
    }
    try {
      const result = await pool.query<{ is_active: boolean; role: string; analyst_permissions: Partial<Record<AnalystPermission, boolean>> }>(
        "SELECT is_active, role, analyst_permissions FROM users WHERE id=$1::uuid",
        [request.user.id],
      );
      const account = result.rows[0];
      if (!account || !account.is_active || account.role !== "analyst") {
        return reply.code(403).send({ status: "error", message: "Analyst account is inactive" });
      }
      if (account.analyst_permissions?.[permission] !== true) {
        return reply.code(403).send({ status: "error", message: `Permission required: ${permission}` });
      }
    } catch (error) {
      request.log.error({ err: error }, "Analyst permission lookup failed");
      return reply.code(503).send({ status: "error", message: "Unable to verify analyst permissions" });
    }
  };
}

export function authorizeRoles(...roles: UserRole[]) {
  return async (
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> => {
    if (!request.user) {
      return reply.code(401).send({
        status: "error",
        message: "Authentication required",
      });
    }

    if (!roles.includes(request.user.role)) {
      return reply.code(403).send({
        status: "error",
        message: "You do not have permission to access this resource",
      });
    }
  };
}
