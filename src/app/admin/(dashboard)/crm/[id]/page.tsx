import type { Metadata } from "next";
import { SectionHeader } from "@/components/admin/SectionHeader";
import { ContactCard } from "./ContactCard";

export const metadata: Metadata = { title: "Ficha · CRM · Presentaciones" };

/** One contact's card. Same protection as every /admin page (layout + /api/admin/crm/*). */
export default async function AdminCrmContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <>
      <SectionHeader tag="CRM" title="Ficha" description="Datos del contacto, historial de envíos y respuestas, y la próxima acción." hideDateRange />
      <ContactCard id={id} />
    </>
  );
}
