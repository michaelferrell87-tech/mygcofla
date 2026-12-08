// Starting staff list: who signs in and which jobs are theirs. Loaded by scripts/seed-staff.ts into
// a real database; the demo uses src/db/seed.ts instead. Roles: owner, manager, sales, office, shop
// (shop never sees money). Sources: Michael on Dec 8, 2026, and his work mail.
// Salespeople and managers enter their own commission plan at first sign-in; add them here (or an
// owner adds them) so their Microsoft sign-in is let in.

export type StaffEntry = { name: string; email: string | null; role: "owner" | "manager" | "sales" | "office" | "shop"; duties: string[]; canSeeCommission?: boolean; storeId?: string; note?: string };

export const STAFF: StaffEntry[] = [
  { name: "Michael Ferrell", email: "michael@gcofla.com", role: "owner", duties: [], canSeeCommission: true },
  // Confirms check, ACH and QuoteMachine payments; approves commission plans and weekly commission.
  { name: "Alexis Sanders", email: "alexis@gcofla.com", role: "office", duties: ["confirms_payments", "approves_commission"], canSeeCommission: true },
  // Also confirms ACH and QuoteMachine payments. Her address isn't confirmed yet, so she is skipped until it's filled in.
  { name: "Keelie", email: null, role: "office", duties: ["confirms_payments"], note: "full name and gcofla.com address to confirm" },
  // Gets the warranty registrations. Shop role: sees carts, owners and warranty steps, no money.
  { name: "Jordon Chargois", email: "jordon@gcofla.com", role: "shop", duties: ["warranty_registrations"] },
];
