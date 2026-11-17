import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import {
  createUser,
  findUserByEmail,
  findUserByEmailOrPhone,
  findUserProfileById,
} from "../repositories/auth.repository";
import { pool } from "../db";

interface RegisterUserInput {
  name: string;
  email: string;
  phone: string;
  password: string;
}

export async function registerUser(data: RegisterUserInput) {
  const normalized = { ...data, name: data.name.trim(), email: data.email.trim().toLowerCase(), phone: data.phone.trim() };
  if (Buffer.byteLength(normalized.password, "utf8") > 72) throw new Error("Password must be at most 72 UTF-8 bytes");
  const existingUser = await findUserByEmailOrPhone(normalized.email, normalized.phone);

  if (existingUser) {
    throw new Error("Email or phone number is already registered");
  }

  // Hash the password before storing it.
  const passwordHash = await bcrypt.hash(normalized.password, 12);

  const user = await createUser({
    name: normalized.name,
    email: normalized.email,
    phone: normalized.phone,
    passwordHash,
  });

  return user;
}
interface LoginInput {
  email: string;
  password: string;
}

export async function loginUser(data: LoginInput) {
  const user = await findUserByEmail(data.email.trim().toLowerCase());

  if (!user) {
    throw new Error("Invalid email or password");
  }

  if (!user.isActive) {
    throw new Error("Account is inactive");
  }

  const isPasswordValid = await bcrypt.compare(
    data.password,
    user.passwordHash,
  );

  if (!isPasswordValid) {
    throw new Error("Invalid email or password");
  }

  const jwtSecret = process.env.JWT_SECRET;

  if (!jwtSecret) {
    throw new Error("JWT_SECRET is not configured");
  }

  const token = jwt.sign(
    {
      role: user.role,
    },
    jwtSecret,
    {
      subject: user.id,
      expiresIn: (process.env.JWT_EXPIRES_IN || "15m") as jwt.SignOptions["expiresIn"],
    },
  );

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
    },
    token,
  };
}

export async function getAuthenticatedUser(userId: string) {
  const user = await findUserProfileById(userId);
  if (!user || !user.isActive) return null;
  return { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role };
}

export async function changeOwnPassword(userId: string, currentPassword: string, newPassword: string) {
  if (Buffer.byteLength(newPassword, "utf8") < 8 || Buffer.byteLength(newPassword, "utf8") > 72) throw new Error("New password must be between 8 and 72 UTF-8 bytes");
  const result = await pool.query("SELECT password_hash,is_active FROM users WHERE id=$1::uuid", [userId]);
  const user = result.rows[0];
  if (!user || !user.is_active) throw new Error("Account is inactive or unavailable");
  if (!await bcrypt.compare(currentPassword, user.password_hash)) throw new Error("Current password is incorrect");
  await pool.query("UPDATE users SET password_hash=$1 WHERE id=$2::uuid AND is_active", [await bcrypt.hash(newPassword, 12), userId]);
}
