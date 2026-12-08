import jwt from "jsonwebtoken";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

const COOKIE_NAME = "kmc_admin_token";

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET is not set");
  }
  return "dev_secret_change_me"; // development only
}

export function signAdminToken(payload) {
  return jwt.sign(payload, getSecret(), {
    expiresIn: "7d",
    algorithm: "HS256",
  });
}

export function verifyAdminToken(token) {
  try {
    return jwt.verify(token, getSecret(), { algorithms: ["HS256"] });
  } catch {
    return null;
  }
}

export async function setAdminCookie(token) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearAdminCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

export async function getAdminSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyAdminToken(token);
}

/**
 * For API routes. Returns null if the request is from a logged-in admin,
 * otherwise a NextResponse (401). Fails closed on any error.
 */
export async function requireAdmin(req) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return null;
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}

export const ADMIN_COOKIE_NAME = COOKIE_NAME;