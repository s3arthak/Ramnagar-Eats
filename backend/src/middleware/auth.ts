import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { User, type UserRole } from "../models/User.js";
import { isFirebaseAdminConfigured, verifyFirebaseIdToken } from "../services/firebase.js";
import { fail } from "../utils/errors.js";

export type AuthRequest = Request & { user?: { id: string; role: UserRole } };

const secret = () => process.env.JWT_SECRET ?? "local-development-secret-change-me";

const VALID_ROLES = ["CUSTOMER", "RESTAURANT", "ADMIN", "RIDER"];

export function signAccessToken(id: string, role: UserRole) {
  return jwt.sign({ sub: id, role }, secret(), { expiresIn: "7d" });
}

/**
 * Verify the bearer token and attach the authenticated user to the request.
 *
 * App JWTs are accepted for every role. Firebase ID tokens are also accepted,
 * but only resolve an existing linked CUSTOMER record — the role always comes
 * from the database, never from the client or token claims for admin access.
 */
export async function authenticate(request: AuthRequest, response: Response, next: NextFunction) {
  const token = request.header("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) {
    fail(response, 401, "Authentication required", "UNAUTHORIZED");
    return;
  }

  try {
    const payload = jwt.verify(token, secret()) as jwt.JwtPayload;
    if (!payload.sub || !VALID_ROLES.includes(payload.role)) {
      throw new Error("Invalid token");
    }
    request.user = { id: payload.sub, role: payload.role };
    next();
    return;
  } catch {
    // Not a valid app JWT; try Firebase ID token verification below.
  }

  if (isFirebaseAdminConfigured()) {
    try {
      const identity = await verifyFirebaseIdToken(token);
      const customer = await User.findOne({ firebaseUid: identity.uid, role: "CUSTOMER" })
        .select("_id role")
        .lean();
      if (customer) {
        request.user = { id: String(customer._id), role: "CUSTOMER" };
        next();
        return;
      }
    } catch {
      // Fall through to the generic 401 so invalid tokens do not reveal config state.
    }
  }

  fail(response, 401, "Invalid or expired session", "UNAUTHORIZED");
}

/** Require one of the given roles on top of authentication. */
export function authorize(...roles: UserRole[]) {
  return (request: AuthRequest, response: Response, next: NextFunction) => {
    if (!request.user) {
      fail(response, 401, "Authentication required", "UNAUTHORIZED");
      return;
    }
    if (!roles.includes(request.user.role)) {
      fail(response, 403, "Insufficient permissions", "FORBIDDEN");
      return;
    }
    next();
  };
}
