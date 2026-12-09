import type { Metadata } from "next";
import { SectionHeader } from "@/components/admin/SectionHeader";
import { CrmHome } from "./CrmHome";

export const metadata: Metadata = { title: "CRM · Presentaciones" };

/**
 * CRM · Presentaciones (Cristian, 2026-12-09): the follow-up of show
 * proposals sent to institutions. Private like the rest of /admin — the
 * dashboard layout runs requireAdminSession(), and every read/write
 * goes through /api/admin/crm/* (admin session only). Opens on "Qué
 * sigue". See docs/CRM_PRESENTACIONES.md.
 */
export default function AdminCrmPage() {
  return (
    <>
      <SectionHeader
        tag="CRM"
        title="Presentaciones"
        description="Seguimiento de las propuestas enviadas a alcaldías, colegios y empresas. Los correos se siguen enviando a mano desde Gmail; aquí se registra qué pasó y qué sigue."
        hideDateRange
      />
      <CrmHome />
    </>
  );
}
