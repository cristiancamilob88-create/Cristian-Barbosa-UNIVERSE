import type { Metadata } from "next";
import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { PageHero } from "@/components/layout/PageHero";
import { TrackedLink } from "@/components/ui/TrackedLink";
import { GoLink } from "@/components/ui/GoLink";
import { buildMetadata } from "@/lib/seo";
import { goLinks } from "@/config/site";

export const metadata: Metadata = buildMetadata({
  title: "Rutina desde cero — gratis, en casa y sin equipo",
  description:
    "La rutina gratis de Cristian Barbosa para empezar desde cero: flexiones, sentadillas, abdominales y plancha, 3 días por semana, en casa y sin equipo.",
  path: "/rutina",
});

/**
 * "Comenta RUTINA" (2026-12-01, Cristian via the video-editor session):
 * a Meta Business Suite automation DMs whoever comments RUTINA on a reel
 * the routine image plus a button to this page — through the short link
 * /rut (src/config/shortLinks.ts), so the panel counts DM visits.
 *
 * Static and light on purpose: people open it from Instagram's in-app
 * browser on a phone. Every exercise, dose and cue below is Cristian's
 * own (the same as the image), nothing added. Then it hands them on: the
 * free class, music, and the paid services that already exist.
 */

const exercises = [
  { name: "Flexiones", cue: "Con rodillas en el piso o normales", dose: "3 × 10" },
  { name: "Sentadillas", cue: "Espalda recta, baja hasta 90°", dose: "3 × 10" },
  { name: "Abdominales", cue: "Sube controlado, sin jalar el cuello", dose: "3 × 10" },
  { name: "Plancha", cue: "Cuerpo recto, abdomen firme", dose: "1 minuto" },
];

const downloadClass =
  "inline-flex items-center justify-center border px-5 py-3 text-sm font-semibold uppercase tracking-wide transition-colors";

export default function RutinaPage() {
  return (
    <>
      <PageHero
        tag="RUTINA GRATIS"
        title="Rutina desde cero"
        description="Gratis · en casa · sin equipo · 3 días por semana: lunes, miércoles y viernes."
      />

      <section className="py-12">
        <Container className="flex max-w-2xl flex-col gap-6">
          <ol className="flex flex-col gap-3">
            {exercises.map((exercise, i) => (
              <li key={exercise.name} className="flex items-center gap-4 border border-steel-dim/40 bg-ink-raised p-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center bg-ember font-display text-xl font-black text-ink">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-xl font-black uppercase tracking-tight text-chalk">
                    {exercise.name}
                  </span>
                  <span className="block text-sm text-steel">{exercise.cue}</span>
                </span>
                <span className="whitespace-nowrap font-mono text-lg text-ember">{exercise.dose}</span>
              </li>
            ))}
          </ol>

          <ul className="flex flex-col gap-2 border-l-2 border-ember/70 pl-4 text-chalk">
            <li>Descansa 60 segundos entre series.</li>
            <li>Si te sale fácil, súmale 2 repeticiones cada semana.</li>
          </ul>

          <p className="text-sm text-steel">
            Por <span className="text-chalk">Cristian Barbosa</span>, 4 veces Campeón Nacional de Calistenia ·{" "}
            <GoLink slug={goLinks.instagram} className="text-chalk underline underline-offset-4 hover:text-ember">
              @cristian_barbosa201
            </GoLink>
          </p>
        </Container>
      </section>

      <section className="pb-12">
        <Container className="flex max-w-2xl flex-col gap-4">
          <h2 className="font-display text-2xl font-black uppercase tracking-tight text-chalk">Guárdala</h2>
          <Image
            src="/rutina/rutina-desde-cero.png"
            alt="Rutina desde cero de Cristian Barbosa: flexiones 3×10, sentadillas 3×10, abdominales 3×10 y plancha 1 minuto."
            width={1080}
            height={1350}
            sizes="(min-width: 672px) 672px, 100vw"
            className="h-auto w-full border border-steel-dim/40"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <TrackedLink
              external
              download
              href="/rutina/rutina-desde-cero.png"
              event={{ name: "cta_click", cta: "rutina_download_image", topic: "rutina" }}
              className={`${downloadClass} border-ember bg-ember text-ink hover:bg-chalk`}
            >
              Descargar imagen
            </TrackedLink>
            <TrackedLink
              external
              download
              href="/rutina/rutina-desde-cero.pdf"
              event={{ name: "cta_click", cta: "rutina_download_pdf", topic: "rutina" }}
              className={`${downloadClass} border-chalk text-chalk hover:bg-chalk hover:text-ink`}
            >
              Descargar PDF
            </TrackedLink>
          </div>
        </Container>
      </section>

      <section className="border-t border-steel-dim/40 py-14">
        <Container className="flex max-w-2xl flex-col gap-6">
          <div className="border border-ember/60 bg-ink-raised p-6">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-ember">Siguiente paso</p>
            <h2 className="mt-3 font-display text-3xl font-black uppercase tracking-tight text-chalk">
              Entrena conmigo gratis
            </h2>
            <p className="mt-3 text-steel">
              Clases gratis en Medellín: martes de 4 a 6 pm en la Casa de la Juventud.
            </p>
            <TrackedLink
              href="/entrenar"
              event={{ name: "cta_click", cta: "intent_training", topic: "rutina" }}
              className="mt-5 inline-flex w-fit items-center bg-ember px-6 py-3 text-sm font-semibold uppercase tracking-wide text-ink transition-colors hover:bg-chalk"
            >
              Quiero entrenar
            </TrackedLink>
          </div>

          <div className="grid gap-px overflow-hidden border border-steel-dim/40 bg-steel-dim/40 sm:grid-cols-2">
            <TrackedLink
              href="/musica"
              event={{ name: "cta_click", cta: "intent_music", topic: "rutina" }}
              className="flex flex-col gap-1 bg-ink p-5 hover:bg-ink-raised"
            >
              <span className="font-display text-lg font-black uppercase tracking-tight text-chalk">Mi música</span>
              <span className="text-sm text-steel">Escucha la música de Cristian Barbosa.</span>
            </TrackedLink>
            <TrackedLink
              href="/servicios"
              event={{ name: "cta_click", cta: "intent_services", topic: "rutina" }}
              className="flex flex-col gap-1 bg-ink p-5 hover:bg-ink-raised"
            >
              <span className="font-display text-lg font-black uppercase tracking-tight text-chalk">
                Asesorías y productos
              </span>
              <span className="text-sm text-steel">Sesión 1:1, coaching, suscripción y más.</span>
            </TrackedLink>
          </div>
        </Container>
      </section>
    </>
  );
}
