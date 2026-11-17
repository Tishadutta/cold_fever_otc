import { eq, or } from "drizzle-orm";
import { db } from "../db";
import { users } from "../db/schema";

/**
 * Find an existing user by email or phone.
 */
export async function findUserByEmailOrPhone(email: string, phone: string) {
  const result = await db
    .select({ id: users.id })
    .from(users)
    .where(or(eq(users.email, email), eq(users.phone, phone)))
    .limit(1);

  return result[0] ?? null;
}

/**
 * Create a new customer account.
 */
export async function createUser(data: {
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
}) {
  const result = await db
    .insert(users)
    .values({
      name: data.name,
      email: data.email,
      phone: data.phone,
      passwordHash: data.passwordHash,
    })
    .returning({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      role: users.role,
      createdAt: users.createdAt,
    });

  return result[0];
}
export async function findUserByEmail(email: string) {
  const result = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  return result[0] ?? null;
}

export async function findUserProfileById(id: string) {
  const result = await db
    .select({ id: users.id, name: users.name, email: users.email, phone: users.phone, role: users.role, isActive: users.isActive })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  return result[0] ?? null;
}
