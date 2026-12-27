import "dotenv/config";
import mongoose from "mongoose";
import { createAppServer } from "./http-server.js";

const port = Number(process.env.PORT ?? 5000);
const mongoUri = process.env.MONGODB_URI;

async function start() {
  if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET must be configured in production");
  }
  if (mongoUri) {
    try {
      await mongoose.connect(mongoUri);
      console.info("MongoDB connected");
    } catch (error) {
      console.error("MongoDB connection failed; API will start without a database.", error);
    }
  }

  const { server } = createAppServer();
  server.listen(port, () => {
    console.info(`API listening at http://localhost:${port}`);
    if (process.env.NODE_ENV !== "test") {
      const run = (label: string, job: () => Promise<unknown>) => {
        void job().catch((error) =>
          console.warn(`[${label}] job failed:`, error instanceof Error ? error.message : "unknown"),
        );
      };
      // Pending-order reminders + daily admin digest check every 2 minutes.
      const maintenance = () =>
        import("./services/scheduled.js").then((m) => m.runScheduledMaintenance());
      setInterval(() => run("scheduled", maintenance), 2 * 60 * 1000);
      setTimeout(() => run("scheduled", maintenance), 30_000);
      // Hourly check for orders delivered ~24h ago -> reorder push.
      const reorder = () =>
        import("./services/reorder.js").then((m) => m.runReorderNotifications());
      setInterval(() => run("reorder", reorder), 60 * 60 * 1000);
      setTimeout(() => run("reorder", reorder), 60_000);
      // Housekeeping: drop old read notifications every 6 hours.
      const cleanup = () =>
        import("./services/scheduled.js").then((m) => m.runNotificationCleanup());
      setInterval(() => run("cleanup", cleanup), 6 * 60 * 60 * 1000);
    }
  });

  const shutdown = async (signal: string) => {
    console.info(`${signal} received, shutting down gracefully…`);
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

void start();
