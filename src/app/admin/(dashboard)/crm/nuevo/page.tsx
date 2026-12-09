import type { Metadata } from "next";
import { SectionHeader } from "@/components/admin/SectionHeader";
import { NewContact } from "./NewContact";

export const metadata: Metadata = { title: "Nuevo seguimiento · CRM · Presentaciones" };

export default function AdminCrmNewPage() {
  return (
    <>
      <SectionHeader
        tag="CRM"
        title="Nuevo seguimiento"
        description="Crea el contacto y después registra el envío en su historial. El correo se envía a mano desde Gmail."
        hideDateRange
      />
      <NewContact />
    </>
  );
}
