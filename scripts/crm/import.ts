// CRM · Presentaciones — private import from the Google Sheet's CSV exports.
//
//   npm run crm:import -- <folder>            simulation (default): nothing is written
//   npm run crm:import -- <folder> --apply    writes, in one transaction
//   add --overwrite to let the Sheet replace values already in Supabase
//   (by default an existing contact only gets its empty fields filled,
//   so a re-import never undoes edits made in the panel)
//
// <folder> holds seguimiento.csv, prospectos.csv, borradores.csv and/or
// historial.csv (Archivo → Descargar → CSV, one per tab). Keep it outside
// the repository or in .crm-import/ (git-ignored): it holds personal data.
// Needs DATABASE_URL. The output shows counts, institution names and row
// numbers only — never emails, phones or addresses.
// See docs/CRM_PRESENTACIONES.md, "Importación".

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { buildImportPlan, IMPORT_TABS, type ImportTab } from "../../src/server/crm/importPlan";
import { applyImportPlan } from "../../src/server/crm/importApply";
import { colombiaToday } from "../../src/config/upcomingShows";

/** Same-day order of a send's steps. */
const STEP = ["envio", "rebote", "reenvio", "respuesta", "radicado", "borrador"];

const EXPECTED = { contactedContacts: 27, sends: 28, prospects: 14, drafts: 6 };

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const overwrite = args.includes("--overwrite");
  const folder = args.find((a) => !a.startsWith("--"));
  if (!folder) {
    console.error("Uso: npm run crm:import -- <carpeta con los CSV> [--apply]");
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL no está definido.");
    process.exit(1);
  }

  const csv: Partial<Record<ImportTab, string>> = {};
  for (const tab of IMPORT_TABS) {
    const file = path.join(folder, `${tab}.csv`);
    if (existsSync(file)) csv[tab] = readFileSync(file, "utf8");
  }
  const found = Object.keys(csv);
  if (found.length === 0) {
    console.error(`No encontré ${IMPORT_TABS.map((t) => `${t}.csv`).join(", ")} en ${folder}.`);
    process.exit(1);
  }

  const plan = buildImportPlan(csv, colombiaToday());
  const s = plan.summary;
  console.log(`\n${apply ? "IMPORTACIÓN REAL" : "SIMULACIÓN (no se escribe nada)"}${overwrite ? " · la hoja reemplaza lo existente" : ""}`);
  console.log(`Pestañas leídas: ${found.join(", ")}`);
  console.log(`Filas: ${IMPORT_TABS.map((t) => `${t} ${s.rowsRead[t]}`).join(" · ")}`);
  for (const tab of IMPORT_TABS) {
    if (s.unknownColumns[tab].length) console.log(`Columnas que no reconocí en ${tab}: ${s.unknownColumns[tab].join(", ")}`);
  }

  console.log("\nCorte inicial (esperado → obtenido):");
  const check = (label: string, expected: number, got: number) =>
    console.log(`  ${got === expected ? "OK " : "!! "} ${label}: ${expected} → ${got}`);
  check("contactos abordados", EXPECTED.contactedContacts, s.contactedContacts);
  check("correos enviados", EXPECTED.sends, s.sends);
  check("prospectos sin contactar", EXPECTED.prospects, s.prospects);
  check("borradores sin enviar", EXPECTED.drafts, s.drafts);

  console.log("\nCómo leí los estados de la hoja:");
  for (const [sheet, status] of Object.entries(s.statusMapping)) console.log(`  «${sheet}» → ${status}`);
  const byStatus = new Map<string, number>();
  for (const c of plan.contacts) byStatus.set(c.fields.status ?? "?", (byStatus.get(c.fields.status ?? "?") ?? 0) + 1);
  console.log(`Contactos por estado: ${[...byStatus].map(([k, n]) => `${k} ${n}`).join(" · ")}`);

  const sabaneta = plan.contacts.filter((c) => /sabaneta/i.test(`${c.fields.entityName} ${c.fields.city ?? ""}`));
  console.log(`\nSabaneta: ${sabaneta.length} contacto(s)`);
  for (const c of sabaneta) {
    console.log(`  ${c.fields.entityName} (${c.fields.city}) · estado ${c.fields.status} («${c.fields.sheetStatus ?? ""}») · radicado ${c.fields.radicado ?? "—"}`);
    const history = plan.events
      .filter((e) => e.contactExternalKey === c.externalKey)
      .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || STEP.indexOf(a.kind) - STEP.indexOf(b.kind));
    // The institution's own public addresses only (no person's data): useful to verify which address bounced.
    for (const e of history) console.log(`    ${e.occurredOn} · ${e.kind}${e.email ? ` → ${e.email}` : ""}${e.radicado ? ` · ${e.radicado}` : ""}`);
  }

  if (plan.warnings.length) {
    console.log(`\nAvisos (${plan.warnings.length}):`);
    for (const w of plan.warnings) console.log(`  [${w.tab}${w.row ? ` fila ${w.row}` : ""}] ${w.message}`);
  }

  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    const result = await applyImportPlan(pool, plan, { dryRun: !apply, overwrite });
    console.log(`\nContactos: ${result.contacts.inserted} nuevos, ${result.contacts.updated} actualizados`);
    console.log(`Historial: ${result.events.inserted} nuevos, ${result.events.updated} actualizados, ${result.events.orphan} sin contacto`);
    console.log(apply ? "\nListo: cambios guardados." : "\nSimulación: la base quedó igual. Para guardar, repite con --apply.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
