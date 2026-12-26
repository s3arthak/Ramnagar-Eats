/**
 * Transactional email abstraction. Business logic only ever calls this interface;
 * the provider is chosen from env:
 *  - OTP_DELIVERY=console        → messages go to the server log (dev)
 *  - SMTP_HOST+SMTP_USER+PASS    → real delivery via SMTP relay (e.g. Brevo SMTP)
 *  - BREVO_API_KEY               → real delivery via the Brevo REST API
 *  - default                     → console (safe local fallback)
 *
 * Only two customer emails are sent: sign-in OTP and order delivered.
 */

import nodemailer from "nodemailer";
import { config } from "../config.js";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface OrderEmailItem {
  name: string;
  quantity: number;
  price: number;
  customizations?: { name: string; optionName: string; price?: number }[];
}

export interface OrderEmailDetails {
  orderNumber: string;
  orderId: string;
  restaurantName?: string;
  customerName?: string;
  items?: OrderEmailItem[];
  address?: { label?: string; formattedAddress?: string; pincode?: string };
  subtotal?: number;
  deliveryFee?: number;
  discount?: number;
  total?: number;
  couponCode?: string;
  paymentMethod?: string;
  note?: string;
  deliveredAt?: string;
}

export interface EmailService {
  sendOtpEmail(to: string, code: string): Promise<void>;
  sendOrderDelivered(to: string, details: OrderEmailDetails): Promise<void>;
}

const FROM = process.env.EMAIL_FROM ?? `${config.brandName} <noreply@ramnagareats.test>`;
const customerWebUrl = () => process.env.CUSTOMER_WEB_URL ?? "http://localhost:3000";

function fromParts(): { name: string; email: string } {
  const match = FROM.match(/^(.*?)\s*<([^>]+)>$/);
  return match ? { name: match[1].trim(), email: match[2] } : { name: config.brandName, email: FROM };
}

/** Reserved TLDs (RFC 2606) and common placeholder domains that can never receive mail. */
const PLACEHOLDER_DOMAINS = ["yourdomain.com", "your-domain.com", "example.com", "example.org", "example.net", "domain.com", "email.com"];

function fromDomainLooksPlaceholder(): boolean {
  const domain = fromParts().email.split("@")[1]?.toLowerCase() ?? "";
  const tld = domain.split(".").pop() ?? "";
  return PLACEHOLDER_DOMAINS.includes(domain) || ["test", "example", "invalid", "localhost"].includes(tld);
}

function warnIfPlaceholderSender() {
  if (fromDomainLooksPlaceholder()) {
    console.warn(
      `[email] EMAIL_FROM is set to a non-deliverable placeholder (${FROM}). ` +
        `Real emails will fail to reach recipients — use a sender address on a domain verified with the email provider.`,
    );
  }
}

/** Human-friendly OTP validity window derived from the configured TTL. */
function otpValidityCopy(): string {
  const minutes = Math.round(config.otp.ttlMs / 60_000);
  return minutes >= 1 ? `${minutes} minutes` : `${Math.round(config.otp.ttlMs / 1000)} seconds`;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function money(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return `${config.currency}${Number.isInteger(rounded) ? rounded : rounded.toFixed(2)}`;
}

function formatDeliveredAt(value?: string): string {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

interface Mail {
  subject: string;
  text: string;
  html: string;
}

/** Shared branded HTML shell — clean, responsive, matches the app's palette. */
function brandedHtml(title: string, bodyLines: string[], opts: { cta?: { label: string; url: string }; bigCode?: string } = {}): string {
  const code = opts.bigCode
    ? `<p style="margin:18px 0;text-align:center;font-size:30px;font-weight:800;letter-spacing:8px;color:#173b35">${opts.bigCode}</p>`
    : "";
  const cta = opts.cta
    ? `<p style="margin:22px 0;text-align:center"><a href="${opts.cta.url}" style="background:#173b35;color:#dafa57;text-decoration:none;padding:12px 26px;border-radius:10px;font-weight:700;display:inline-block">${opts.cta.label}</a></p>`
    : "";
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;border:1px solid #e2e9e1;border-radius:14px;overflow:hidden">
  <div style="background:#173b35;color:#dafa57;padding:16px 24px;font-size:17px;font-weight:800;letter-spacing:.4px">${config.brandName}</div>
  <div style="padding:24px;color:#173b35">
    <h1 style="font-size:19px;margin:0 0 10px">${title}</h1>
    ${bodyLines.map((line) => `<p style="margin:7px 0;line-height:1.55;color:#3d554c">${line}</p>`).join("")}
    ${code}
    ${cta}
  </div>
  <div style="background:#f4f7f3;padding:12px 24px;font-size:11px;color:#6a7b75">You received this because of activity on ${config.brandName}. No reply needed.</div>
</div>`;
}

const trackUrl = (orderId: string) => `${customerWebUrl()}/orders/${orderId}`;

function deliveredHtml(details: OrderEmailDetails): string {
  const items = details.items ?? [];
  const itemRows = items
    .map((item) => {
      const custom = (item.customizations ?? []).map((c) => c.optionName).filter(Boolean).join(", ");
      return `<tr>
        <td style="padding:10px 0;border-bottom:1px solid #edf1ea;color:#173b35;font-size:14px"><b>${item.quantity} ×</b> ${escapeHtml(item.name)}${
          custom ? `<br><span style="font-size:12px;color:#6a7b75">${escapeHtml(custom)}</span>` : ""
        }</td>
        <td style="padding:10px 0;border-bottom:1px solid #edf1ea;text-align:right;color:#173b35;font-size:14px;white-space:nowrap">${money(item.price * item.quantity)}</td>
      </tr>`;
    })
    .join("");
  const subtotal = details.subtotal ?? items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discount = details.discount ?? 0;
  const deliveryFee = details.deliveryFee ?? 0;
  const total = details.total ?? subtotal + deliveryFee - discount;
  const row = (label: string, value: string, bold = false) =>
    `<tr><td style="padding:5px 0;color:${bold ? "#173b35" : "#5b6f68"};font-size:${bold ? 15 : 13}px;${bold ? "font-weight:800" : ""}">${label}</td><td style="padding:5px 0;text-align:right;color:${bold ? "#173b35" : "#5b6f68"};font-size:${bold ? 15 : 13}px;${bold ? "font-weight:800" : ""}">${value}</td></tr>`;
  const address = details.address;
  const addressLine = address
    ? `${escapeHtml(address.formattedAddress ?? "")}${address.pincode ? ` — ${escapeHtml(address.pincode)}` : ""}`
    : "";
  const metaRows = [
    ["Order number", escapeHtml(details.orderNumber)],
    details.restaurantName ? ["Restaurant", escapeHtml(details.restaurantName)] : null,
    details.deliveredAt ? ["Delivered", escapeHtml(formatDeliveredAt(details.deliveredAt))] : null,
    details.paymentMethod ? ["Payment", details.paymentMethod === "COD" ? "Cash on Delivery" : "Card / UPI"] : null,
  ].filter(Boolean) as [string, string][];

  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;background:#f4f7f3;padding:18px">
  <div style="border-radius:18px;overflow:hidden;border:1px solid #e2e9e1;background:#ffffff">
    <div style="background:linear-gradient(135deg,#173b35,#245a4f);color:#ffffff;padding:26px 24px 22px">
      <p style="margin:0;font-size:13px;font-weight:800;letter-spacing:2px;color:#dafa57">${escapeHtml(config.brandName.toUpperCase())}</p>
      <h1 style="margin:10px 0 6px;font-size:26px;line-height:1.2;color:#ffffff">Delivered hot &amp; fresh 🎉</h1>
      <p style="margin:0;font-size:14px;line-height:1.5;color:#d7e5df">Hi ${escapeHtml(details.customerName || "there")}, your order ${
        details.restaurantName ? `from <b style="color:#ffffff">${escapeHtml(details.restaurantName)}</b> ` : ""
      }has arrived. Enjoy your meal!</p>
    </div>
    <div style="padding:22px 24px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:18px;background:#f7faf6;border-radius:12px">
        <tr>${metaRows
          .map(
            ([label, value]) =>
              `<td style="padding:10px 12px;vertical-align:top"><div style="font-size:10px;letter-spacing:.8px;text-transform:uppercase;color:#7a8b85;font-weight:700">${label}</div><div style="font-size:13px;color:#173b35;font-weight:700;margin-top:3px">${value}</div></td>`,
          )
          .join("")}</tr>
      </table>

      <h2 style="margin:0 0 6px;font-size:16px;color:#173b35">Your order</h2>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${itemRows}</table>

      <h2 style="margin:20px 0 4px;font-size:16px;color:#173b35">Bill summary</h2>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${row("Item total", money(subtotal))}
        ${row("Delivery fee", deliveryFee > 0 ? money(deliveryFee) : "FREE")}
        ${discount > 0 ? row(`Discount${details.couponCode ? ` (${escapeHtml(details.couponCode)})` : ""}`, `−${money(discount)}`) : ""}
        ${row("Total paid", money(total), true)}
      </table>

      ${addressLine ? `<h2 style="margin:20px 0 6px;font-size:16px;color:#173b35">Delivered to</h2><p style="margin:0;font-size:13px;line-height:1.55;color:#3d554c">${escapeHtml(address?.label ?? "")}${address?.label ? " · " : ""}${addressLine}</p>` : ""}
      ${details.note ? `<p style="margin:12px 0 0;font-size:12px;color:#6a7b75"><b>Note:</b> ${escapeHtml(details.note)}</p>` : ""}

      <p style="margin:24px 0 0;text-align:center"><a href="${trackUrl(details.orderId)}" style="display:inline-block;background:#173b35;color:#dafa57;text-decoration:none;padding:12px 28px;border-radius:999px;font-weight:800;font-size:14px">View order details &amp; bill</a></p>
    </div>
    <div style="background:#f7faf6;padding:12px 24px;font-size:11px;color:#6a7b75;text-align:center">Thanks for ordering from ${escapeHtml(config.brandName)}.</div>
  </div>
</div>`;
}

/** Shared message builders — every provider renders the same branded content. */
const messages = {
  otp(code: string): Mail {
    const validity = otpValidityCopy();
    return {
      subject: `Your ${config.brandName} verification code: ${code}`,
      text: `Your verification code is ${code}.\n\nIt expires in ${validity}. If you didn't request this, you can ignore this email.`,
      html: brandedHtml(`Sign in to ${config.brandName}`, [`Use this code to verify your email. It expires in ${validity}.`], { bigCode: code }),
    };
  },
  orderDelivered(details: OrderEmailDetails): Mail {
    const itemsText = (details.items ?? []).map((item) => `${item.quantity} x ${item.name} — ${money(item.price * item.quantity)}`).join("\n");
    const addressText = details.address
      ? `${details.address.label ? `${details.address.label}: ` : ""}${details.address.formattedAddress ?? ""}${details.address.pincode ? `, ${details.address.pincode}` : ""}`
      : "";
    const text = [
      `Hi ${details.customerName || "there"}, your order ${details.orderNumber}${details.restaurantName ? ` from ${details.restaurantName}` : ""} has been delivered. Enjoy your meal!`,
      "",
      "Your order:",
      itemsText,
      "",
      `Item total: ${money(details.subtotal ?? 0)}`,
      `Delivery fee: ${money(details.deliveryFee ?? 0)}`,
      details.discount ? `Discount: -${money(details.discount)}` : "",
      `Total: ${money(details.total ?? 0)}`,
      "",
      addressText ? `Delivered to: ${addressText}` : "",
      details.note ? `Note: ${details.note}` : "",
      "",
      `View order details & bill: ${trackUrl(details.orderId)}`,
    ]
      .filter((line) => line !== "")
      .join("\n");
    return {
      subject: `Order ${details.orderNumber} delivered — here is your bill`,
      text,
      html: deliveredHtml({ ...details, deliveredAt: details.deliveredAt ?? new Date().toISOString() }),
    };
  },
};

/** Real Brevo transactional API (free tier: 300 emails/day). */
class BrevoEmailProvider implements EmailService {
  private readonly apiKey = process.env.BREVO_API_KEY ?? "";

  private async send(message: EmailMessage) {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": this.apiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: fromParts(),
        to: [{ email: message.to }],
        subject: message.subject,
        textContent: message.text,
        htmlContent: message.html,
      }),
      // Fail fast (15 s) instead of hanging the OTP request for minutes.
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Brevo send failed (${response.status}): ${detail.slice(0, 300)}`);
    }
  }

  async sendOtpEmail(to: string, code: string) {
    await this.send({ to, ...messages.otp(code) });
  }
  async sendOrderDelivered(to: string, details: OrderEmailDetails) {
    await this.send({ to, ...messages.orderDelivered(details) });
  }
}

/** SMTP provider (NodeMailer) — used by Brevo SMTP relay and any other SMTP server. */
class SmtpEmailProvider implements EmailService {
  private readonly transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? "",
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: false, // STARTTLS on 587
    requireTLS: true,
    auth: {
      user: process.env.SMTP_USER ?? "",
      pass: process.env.SMTP_PASS ?? "",
    },
    // Bounded timeouts: an unreachable relay must fail in seconds, not the
    // NodeMailer default of 2 minutes, so OTP requests never hang.
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 15_000,
  });

  private async send(message: EmailMessage) {
    const info = await this.transport.sendMail({ from: FROM, to: message.to, subject: message.subject, text: message.text, html: message.html });
    if (!info.accepted.includes(message.to)) {
      throw new Error(`SMTP send rejected (${info.response ?? "no response"})`);
    }
  }

  async sendOtpEmail(to: string, code: string) {
    await this.send({ to, ...messages.otp(code) });
  }
  async sendOrderDelivered(to: string, details: OrderEmailDetails) {
    await this.send({ to, ...messages.orderDelivered(details) });
  }
}

/** Development provider: writes to the server log. Never sends real mail. */
class ConsoleEmailProvider implements EmailService {
  private async send(message: EmailMessage) {
    console.info(`[email] To: ${message.to}\n[email] Subject: ${message.subject}\n[email] ${message.text.replace(/\n/g, "\n[email] ")}`);
  }

  async sendOtpEmail(to: string, code: string) {
    await this.send({ to, ...messages.otp(code) });
  }
  async sendOrderDelivered(to: string, details: OrderEmailDetails) {
    await this.send({ to, ...messages.orderDelivered(details) });
  }
}

function provider(): EmailService {
  const delivery = (process.env.OTP_DELIVERY ?? "").toLowerCase();
  // Force console delivery for local testing even when real credentials are present.
  if (delivery === "console") return new ConsoleEmailProvider();
  // Explicit SMTP request, or auto-detect when SMTP is configured (no API key).
  if (delivery === "smtp" || (delivery !== "brevo" && process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)) {
    warnIfPlaceholderSender();
    return new SmtpEmailProvider();
  }
  if (delivery === "brevo" || process.env.BREVO_API_KEY) {
    warnIfPlaceholderSender();
    return new BrevoEmailProvider();
  }
  return new ConsoleEmailProvider();
}

export const emailService: EmailService = provider();
