// Loads the demo stores, people and carts into the database in DATABASE_URL. For a preview branch
// only: it refuses to run against production.
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "../src/db/schema";
import { seedDemo } from "../src/db/seed";

const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL isn't set."); process.exit(1); }
if (process.env.VERCEL_ENV === "production" || process.env.SEED_CONFIRM !== "demo") {
  console.error("Seeding loads demo carts. Set SEED_CONFIRM=demo on a preview database to run it.");
  process.exit(1);
}
const pool = new Pool({ connectionString: url });
await seedDemo(drizzle(pool, { schema }) as never);
await pool.end();
console.log("Demo data loaded.");
