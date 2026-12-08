// Warranty at the close: print the make's form filled in, and register with the maker or prompt the
// clerk with every field ready to paste. No maker registration API is known yet; one would plug in
// here as how: "api" behind the same step.
//
// OPEN QUESTION (for Michael): which form prints for each make, and how HuntVe and the battery
// makers register. Makes marked "unknown" below show the clerk a prompt to find out once.

import { addDays } from "./util";

export type WarrantyHow = "portal" | "api" | "paper" | "unknown";
export type MakerWarranty = { make: string; how: WarrantyHow; portal: string | null; note: string };

const MAKERS: MakerWarranty[] = [
  { make: "Club Car", how: "portal", portal: "Club Car Links", note: "Register the sale on Club Car Links under Warranty Registration." },
  { make: "MadJax", how: "portal", portal: "MadJax Dealer Portal", note: "Register on the MadJax Dealer Portal." },
  { make: "HuntVe", how: "unknown", portal: null, note: "How HuntVe registers isn't on file yet. Ask Michael and note it here." },
  { make: "Kawasaki", how: "unknown", portal: null, note: "How Kawasaki registers isn't on file yet." },
  { make: "Eco Battery", how: "unknown", portal: null, note: "Eco Battery lithium packs must be registered within 60 days of sale." },
];

export function makerWarranty(make: string): MakerWarranty {
  return MAKERS.find((m) => m.make.toLowerCase() === make.toLowerCase()) ?? { make, how: "unknown", portal: null, note: `How ${make} registers isn't on file yet.` };
}

export type WarrantyInput = {
  unit: { make: string; model: string; serial: string; modelYear: number | null; battery: string | null; color: string | null };
  owner: { name: string; email: string | null; phone: string | null };
  saleDate: string;
  storeName: string;
};

export type WarrantyPlan = MakerWarranty & { fields: Record<string, string>; deadline: string | null };

// One plan for the cart's maker, plus one for a lithium pack that registers on its own.
export function warrantyPlans(i: WarrantyInput, deadlineDays: Record<string, number>): WarrantyPlan[] {
  const fields = {
    "Owner name": i.owner.name,
    "Owner email": i.owner.email ?? "",
    "Owner phone": i.owner.phone ?? "",
    Serial: i.unit.serial,
    Model: i.unit.model,
    "Model year": i.unit.modelYear ? String(i.unit.modelYear) : "",
    Color: i.unit.color ?? "",
    "Sale date": i.saleDate,
    Dealer: `Golf Cars of Louisiana, ${i.storeName}`,
  };
  const plans: WarrantyPlan[] = [];
  const main = makerWarranty(i.unit.make);
  plans.push({ ...main, fields, deadline: deadlineDays[main.make] != null ? addDays(i.saleDate, deadlineDays[main.make]!) : null });
  if (i.unit.battery && /eco\s*battery/i.test(i.unit.battery)) {
    const eco = makerWarranty("Eco Battery");
    plans.push({ ...eco, fields: { ...fields, Battery: i.unit.battery }, deadline: addDays(i.saleDate, deadlineDays["Eco Battery"] ?? 60) });
  }
  return plans;
}
