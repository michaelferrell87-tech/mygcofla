// What MyGCOFLA reads from Lightspeed in phase 1. Lightspeed keeps money and stock counts; phase 1
// reads it and writes nothing back (decided Dec 8: the ERP sits on top of Lightspeed).

export type LsCustomer = { id: string; name: string; email: string | null; phone: string | null };
export type LsSaleLine = { itemId: string; serial: string | null; description: string; unitPriceCents: number; quantity: number };
export type LsPayment = { id: string; amountCents: number; type: string; at: string };
export type LsSale = {
  saleId: string;
  shopId: string;
  completed: boolean;
  voided: boolean;
  completedAt: string | null;
  employeeId: string | null;
  customer: LsCustomer | null;
  subtotalCents: number;      // before tax, after discounts
  discountCents: number;
  taxCents: number;
  totalCents: number;
  lines: LsSaleLine[];
  payments: LsPayment[];
};

export interface LightspeedReader {
  readonly name: string;
  /** The newest sale whose line carries this serial (serialized item), or null. */
  findSaleBySerial(serial: string): Promise<LsSale | null>;
  /** Re-reads a sale live, for the checks right before Mark sold and for payment refreshes. */
  getSale(saleId: string): Promise<LsSale | null>;
  /** The item a serial is on, for intake matching. */
  findItemBySerial(serial: string): Promise<{ itemId: string; description: string } | null>;
}
