import "server-only";
import type { Pool } from "pg";
import { upsertCrmContactByKey, upsertCrmEventByKey } from "@/server/db/repositories/crm";
import type { ImportPlan } from "./importPlan";

export interface ImportResult {
  dryRun: boolean;
  contacts: { inserted: number; updated: number };
  events: { inserted: number; updated: number; orphan: number };
}

/**
 * Writes an import plan in ONE transaction. With `dryRun` (the default
 * the script uses) it runs every statement and then rolls back, so the
 * simulation reports exactly what a real run would insert or update —
 * and leaves the database untouched. Contacts and events are upserted by
 * their external key, so running it twice changes nothing the second
 * time (only "updated" counts). On contacts that already exist it only
 * fills empty fields unless `overwrite` — so a re-import never undoes an
 * edit made in the panel.
 */
export async function applyImportPlan(
  pool: Pool,
  plan: ImportPlan,
  { dryRun, overwrite = false }: { dryRun: boolean; overwrite?: boolean },
): Promise<ImportResult> {
  const result: ImportResult = {
    dryRun,
    contacts: { inserted: 0, updated: 0 },
    events: { inserted: 0, updated: 0, orphan: 0 },
  };
  const client = await pool.connect();
  try {
    await client.query("begin");
    for (const contact of plan.contacts) {
      result.contacts[await upsertCrmContactByKey(client, contact, { overwrite })]++;
    }
    for (const event of plan.events) {
      result.events[await upsertCrmEventByKey(client, event)]++;
    }
    await client.query(dryRun ? "rollback" : "commit");
    return result;
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}
