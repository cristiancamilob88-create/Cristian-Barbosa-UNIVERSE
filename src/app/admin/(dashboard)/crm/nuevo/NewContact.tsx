"use client";

import { useRouter } from "next/navigation";
import { createCrmContact, errorMessage } from "@/lib/adminCrm";
import type { CrmContactCreate } from "@/lib/crm";
import { ContactForm } from "../ContactForm";

/** "Registrar un nuevo seguimiento": creates the contact, then opens its card to log the first send. */
export function NewContact() {
  const router = useRouter();
  return (
    <ContactForm
      submitLabel="Crear contacto"
      onSubmit={async (patch) => {
        const contact = await createCrmContact(patch as CrmContactCreate).catch((err) => {
          throw new Error(errorMessage(err));
        });
        router.push(`/admin/crm/${contact.id}`);
      }}
    />
  );
}
