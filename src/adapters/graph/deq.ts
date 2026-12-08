// The Sold with DEQ workbook on SharePoint. While accounting still uses the workbook, every DEQ row
// MyGCOFLA writes is also appended there through Microsoft Graph (Sites.Selected), so nobody types it
// twice. After phase 1 the workbook becomes an export from the app.
//
// OPEN SEAM: needs an Entra app with Sites.Selected granted on the workbook's site, plus the workbook
// and table ids (GRAPH_DEQ_WORKBOOK_ID). Until then rows wait in the app as "not connected".

import { NotConnectedError } from "../errors";

export type DeqRow = {
  saleDate: string; store: string; serial: string; model: string; customer: string; salesperson: string;
  sale: number; cost: number; gp: number; lsvTires: boolean; floorplanToPay: number | null;
};

export interface DeqWorkbook {
  readonly name: string;
  append(row: DeqRow): Promise<{ rowIndex: number }>;
}

export class GraphDeqWorkbook implements DeqWorkbook {
  readonly name = "graph";
  async append(_row: DeqRow): Promise<{ rowIndex: number }> {
    throw new NotConnectedError("graph", "The Sold with DEQ workbook isn't connected yet; the row is kept in MyGCOFLA.");
  }
}

export class FakeDeqWorkbook implements DeqWorkbook {
  readonly name = "fake";
  rows: DeqRow[] = [];
  async append(row: DeqRow) { this.rows.push(row); return { rowIndex: this.rows.length }; }
}
