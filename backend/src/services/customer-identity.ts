import { randomBytes } from "node:crypto";
import { config } from "../config.js";
import { User } from "../models/User.js";
import { conflict } from "../utils/errors.js";
import { hashPassword } from "../utils/password.js";
import { normalizePhone } from "../utils/phone.js";
import type { FirebaseIdentity } from "./firebase.js";

export interface ResolvedCustomer {
  user: InstanceType<typeof User>;
  isNew: boolean;
}

/** Stored legacy phones may be E.164, bare country code, or local 10 digits. */
function phoneVariants(e164: string): string[] {
  const digits = e164.replace(/^\+/, "");
  const countryCode = config.phoneCountryCode;
  const local = digits.startsWith(countryCode) ? digits.slice(countryCode.length) : "";
  return [...new Set([e164, digits, local].filter(Boolean))];
}

function sameNormalizedPhone(stored: string | undefined, verified: string): boolean {
  if (!stored) return false;
  try {
    return normalizePhone(stored) === verified;
  } catch {
    return stored === verified;
  }
}

const ACCOUNT_CONFLICT_MESSAGE =
  "This phone number needs help linking to an account. Please contact support.";
const ACCOUNT_CONFLICT_CODE = "ACCOUNT_CONFLICT";

/**
 * Map a verified Firebase Phone identity to exactly one customer record.
 *
 * - Same firebaseUid wins.
 * - A single existing customer with the same normalized phone is linked.
 * - Ambiguous duplicates or a conflicting UID/phone pairing stop with 409.
 * - Only CUSTOMER records are created or linked.
 */
export async function resolveCustomerIdentity(identity: FirebaseIdentity): Promise<ResolvedCustomer> {
  const uidMatch = await User.findOne({ role: "CUSTOMER", firebaseUid: identity.uid });
  if (uidMatch) {
    if (uidMatch.phone && !sameNormalizedPhone(uidMatch.phone, identity.phone)) {
      throw conflict(ACCOUNT_CONFLICT_MESSAGE, ACCOUNT_CONFLICT_CODE);
    }
    if (!uidMatch.phone) {
      const other = await User.findOne({
        role: "CUSTOMER",
        phone: { $in: phoneVariants(identity.phone) },
        _id: { $ne: uidMatch._id },
      });
      if (other) throw conflict(ACCOUNT_CONFLICT_MESSAGE, ACCOUNT_CONFLICT_CODE);
      uidMatch.phone = identity.phone;
      await uidMatch.save();
    }
    return { user: uidMatch, isNew: false };
  }

  const phoneMatches = await User.find({
    role: "CUSTOMER",
    phone: { $in: phoneVariants(identity.phone) },
  });
  if (phoneMatches.length > 1) {
    throw conflict(ACCOUNT_CONFLICT_MESSAGE, ACCOUNT_CONFLICT_CODE);
  }

  if (phoneMatches.length === 1) {
    const match = phoneMatches[0];
    if (match.firebaseUid && match.firebaseUid !== identity.uid) {
      throw conflict(ACCOUNT_CONFLICT_MESSAGE, ACCOUNT_CONFLICT_CODE);
    }
    if (!match.firebaseUid) {
      const byUid = await User.findOne({ role: "CUSTOMER", firebaseUid: identity.uid, _id: { $ne: match._id } });
      if (byUid) throw conflict(ACCOUNT_CONFLICT_MESSAGE, ACCOUNT_CONFLICT_CODE);
      match.firebaseUid = identity.uid;
    }
    // Keep the verified E.164 form canonical for future phone lookups.
    match.phone = identity.phone;
    await match.save();
    return { user: match, isNew: false };
  }

  const name = identity.name?.trim().slice(0, 80) || `Customer ${identity.phone.slice(-4)}`;
  try {
    const user = await User.create({
      name,
      phone: identity.phone,
      ...(identity.email ? { email: identity.email.trim().toLowerCase() } : {}),
      emailVerified: Boolean(identity.email),
      firebaseUid: identity.uid,
      passwordHash: hashPassword(randomBytes(24).toString("hex")),
      role: "CUSTOMER",
    });
    return { user, isNew: true };
  } catch (error: unknown) {
    // A concurrent first login may create the account first. Resolve once more.
    if (typeof error === "object" && error && "code" in error && (error as { code?: number }).code === 11000) {
      const byUid = await User.findOne({ role: "CUSTOMER", firebaseUid: identity.uid });
      if (byUid) return { user: byUid, isNew: false };
      const byPhone = await User.findOne({
        role: "CUSTOMER",
        phone: { $in: phoneVariants(identity.phone) },
      });
      if (byPhone) {
        if (byPhone.firebaseUid && byPhone.firebaseUid !== identity.uid) {
          throw conflict(ACCOUNT_CONFLICT_MESSAGE, ACCOUNT_CONFLICT_CODE);
        }
        byPhone.firebaseUid = identity.uid;
        byPhone.phone = identity.phone;
        await byPhone.save();
        return { user: byPhone, isNew: false };
      }
      throw conflict(ACCOUNT_CONFLICT_MESSAGE, ACCOUNT_CONFLICT_CODE);
    }
    throw error;
  }
}
