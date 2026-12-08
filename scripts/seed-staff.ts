// Loads the four stores and config/staff.ts into the database named by DATABASE_URL: adds people who aren't there and
// sets role and duties on those who are (matched by email). Sends nothing. Needs STAFF_CONFIRM=yes.
//   STAFF_CONFIRM=yes DATABASE_URL=... npx tsx scripts/seed-staff.ts
import { sql } from "drizzle-orm";
import { getDb } from "../src/db/client";
import { people, auditEvents, stores } from "../src/db/schema";
import { STORES } from "../src/lib/lightspeedSync";
import { STAFF } from "../config/staff";
import { newId } from "../src/lib/util";

async function main() {
  if (process.env.STAFF_CONFIRM !== "yes") throw new Error("Set STAFF_CONFIRM=yes to load the staff list.");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL isn't set; the demo database seeds itself.");
  const db = await getDb();
  // The four stores first (intake and staff need them). Their Lightspeed shop ids come from the
  // Lightspeed screen once Lightspeed is connected.
  for (const st of STORES) await db.insert(stores).values({ id: st.id, name: st.name }).onConflictDoNothing();
  for (const s of STAFF) {
    if (!s.email) { console.log(`skipped ${s.name}: no email yet (${s.note ?? ""})`); continue; }
    const email = s.email.toLowerCase();
    const [have] = await db.select().from(people).where(sql`lower(${people.email}) = ${email}`);
    if (have) {
      await db.update(people).set({ role: s.role, duties: s.duties, canSeeCommission: Boolean(s.canSeeCommission), storeId: s.storeId ?? have.storeId }).where(sql`${people.id} = ${have.id}`);
      console.log(`updated ${s.name}`);
    } else {
      const [p] = await db.insert(people).values({ id: newId("p"), name: s.name, email, role: s.role, duties: s.duties, canSeeCommission: Boolean(s.canSeeCommission), storeId: s.storeId ?? null }).returning();
      await db.insert(auditEvents).values({ actor: "seed-staff", subject: `person:${p!.id}`, action: "person_added", after: { email, role: s.role, duties: s.duties } });
      console.log(`added ${s.name}`);
    }
  }
}
main().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
