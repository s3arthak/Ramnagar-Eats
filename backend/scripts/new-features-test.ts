import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

process.env.DELIVERY_FEE_FREE_ABOVE = "99999";
process.env.BASE_DELIVERY_FEE = "20";
process.env.SERVICE_RADIUS_KM = "5";
process.env.JWT_SECRET = "test-secret";
process.env.OTP_DELIVERY = "console";
process.env.OTP_RESEND_COOLDOWN_MS = "100";
process.env.FIREBASE_PROJECT_ID = "";
process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "";
process.env.GOOGLE_APPLICATION_CREDENTIALS = "";

async function main() {
  const mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri("ramnagar-eats");
  const { createAppServer } = await import("../src/http-server.js");
  const { seedDatabase } = await import("../src/seed.js");
  await seedDatabase(process.env.MONGODB_URI);
  const { server } = createAppServer();
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  const base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 5000}`;
  console.log("base", base);

  async function request(path: string, options: any = {}, token?: string) {
    const headers: any = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${base}${path}`, { ...options, headers });
    let body: any = null;
    try { body = await res.json(); } catch {}
    return { status: res.status, body };
  }
  async function sendOtp(email: string) { return request("/api/v1/auth/send-otp", { method: "POST", body: JSON.stringify({ email }) }); }
  async function devCode(email: string) { const r = await request(`/api/v1/auth/dev-otp?email=${encodeURIComponent(email)}`); return r.body.code; }
  async function verifyOtp(email: string, code: string, role?: string) { return request("/api/v1/auth/verify-otp", { method: "POST", body: JSON.stringify({ email, code, ...(role ? { role } : {}) }) }); }
  async function login(email: string, role?: string) {
    await sendOtp(email);
    const code = await devCode(email);
    const r = await verifyOtp(email, code, role);
    return r.body.token;
  }

  const adminToken = await login("ramnagareats@gmail.com", "ADMIN");
  console.log("admin login", !!adminToken);
  const ownerToken = await login("kitchen@ramnagareats.test", "RESTAURANT");
  console.log("owner login", !!ownerToken);
  const customerToken = await login("demo@ramnagareats.test", "CUSTOMER");
  console.log("customer login", !!customerToken);

  const rests = await request("/api/v1/restaurants", {}, customerToken);
  const restaurantId = rests.body?.restaurants?.[0]?.id;
  console.log("restaurantId", restaurantId);
  // Help ticket flow
  const create = await request("/api/v1/users/help-tickets", { method: "POST", body: JSON.stringify({ restaurantId, subject: "Test", message: "Need help" }) }, customerToken);
  console.log("create ticket", create.status, create.body?.ticket?.id);
  const ticketId = create.body?.ticket?.id;
  const listC = await request("/api/v1/users/help-tickets", {}, customerToken);
  console.log("customer tickets", listC.body?.tickets?.length);
  const replyC = await request(`/api/v1/users/help-tickets/${ticketId}/replies`, { method: "POST", body: JSON.stringify({ message: "more info" }) }, customerToken);
  console.log("customer reply", replyC.status);
  const listR = await request("/api/v1/restaurant/help-tickets", {}, ownerToken);
  console.log("restaurant tickets", listR.body?.tickets?.length);
  const replyR = await request(`/api/v1/restaurant/help-tickets/${ticketId}/replies`, { method: "POST", body: JSON.stringify({ message: "we will fix" }) }, ownerToken);
  console.log("restaurant reply", replyR.status);
  const statusR = await request(`/api/v1/restaurant/help-tickets/${ticketId}/status`, { method: "PATCH", body: JSON.stringify({ status: "RESOLVED" }) }, ownerToken);
  console.log("resolve", statusR.status, statusR.body?.ticket?.status);
  const listA = await request("/api/v1/admin/help-tickets", {}, adminToken);
  console.log("admin tickets", listA.body?.tickets?.length);

  // FCM token register
  const fcm = await request("/api/v1/restaurant/fcm-token", { method: "POST", body: JSON.stringify({ token: "test-token-1234567890" }) }, ownerToken);
  console.log("fcm register", fcm.status);
  const fcmDel = await request("/api/v1/restaurant/fcm-token", { method: "DELETE", body: JSON.stringify({ token: "test-token-1234567890" }) }, ownerToken);
  console.log("fcm delete", fcmDel.status);

  // Upload auto-crop
  const { default: sharp } = await import("sharp");
  const img = await sharp({ create: { width: 100, height: 50, channels: 3, background: { r: 255, g: 0, b: 0 } } }).png().toBuffer();
  const form = new FormData();
  form.append("file", new Blob([img], { type: "image/png" }), "test.png");
  const up = await fetch(`${base}/api/v1/uploads?folder=avatars`, { method: "POST", headers: { Authorization: `Bearer ${customerToken}` }, body: form });
  const upBody = await up.json();
  console.log("upload avatar", up.status, upBody?.image?.url);

  // Notification banner create + push (restaurant)
  const img2 = await (await import("sharp")).default({ create: { width: 200, height: 100, channels: 3, background: { r: 0, g: 0, b: 255 } } }).png().toBuffer();
  const fd2 = new FormData();
  fd2.append("file", new Blob([img2], { type: "image/png" }), "banner.png");
  fd2.append("title", "Test Banner");
  fd2.append("description", "Desc");
  fd2.append("pushNow", "true");
  const nb = await fetch(`${base}/api/v1/restaurant/notifications`, { method: "POST", headers: { Authorization: `Bearer ${ownerToken}` }, body: fd2 });
  const nbBody = await nb.json();
  console.log("restaurant banner create", nb.status, nbBody?.banner?.id);
  const bid = nbBody?.banner?.id;
  if (bid) {
    const push = await request(`/api/v1/restaurant/notifications/${bid}/push`, { method: "POST" }, ownerToken);
    console.log("restaurant push", push.status, push.body?.message);
  }

  // Admin notification banner create + push
  const fd3 = new FormData();
  fd3.append("file", new Blob([img2], { type: "image/png" }), "abanner.png");
  fd3.append("title", "Admin Banner");
  fd3.append("description", "Admin desc");
  fd3.append("pushNow", "true");
  const ab = await fetch(`${base}/api/v1/admin/notifications`, { method: "POST", headers: { Authorization: `Bearer ${adminToken}` }, body: fd3 });
  const abBody = await ab.json();
  console.log("admin banner create", ab.status, abBody?.banner?.id);
  const abid = abBody?.banner?.id;
  if (abid) {
    const apush = await request(`/api/v1/admin/notifications/${abid}/push`, { method: "POST" }, adminToken);
    console.log("admin push", apush.status, apush.body?.message);
  }

  server.close();
  await mongod.stop();
  console.log("DONE");
}

main().catch((e) => { console.error(e); process.exit(1); });