import type { Metadata } from "next";
import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { PageHero } from "@/components/layout/PageHero";
import { TrackedLink } from "@/components/ui/TrackedLink";
import { CheckoutLink } from "@/components/ui/CheckoutLink";
import { Reveal } from "@/components/ui/Reveal";
import { GoLink } from "@/components/ui/GoLink";
import { buildMetadata } from "@/lib/seo";
import { goLinks } from "@/config/site";
import { formatCents } from "@/lib/format";

export const metadata: Metadata = buildMetadata({
  title: "Rutina desde cero — gratis, en casa y sin equipo",
  description:
    "La rutina gratis de Cristian Barbosa para empezar desde cero: flexiones, sentadillas, abdominales y plancha, 3 días por semana, en casa y sin equipo.",
  path: "/rutina",
});

/**
 * "Comenta RUTINA" (2026-12-01): a Meta Business Suite automation DMs
 * whoever comments RUTINA on a reel a button to this page, through the
 * short link /rut (src/config/shortLinks.ts).
 *
 * Reordered 2026-12-02 (Cristian: show our products and services as fast
 * as possible, plus shows and a way into /redes): the routine first,
 * because that's what they were promised, then what can be paid today,
 * then shows, then the downloads. Exercises, doses and cues are
 * Cristian's own (same as the image); prices are the ones on /servicios.
 */

const exercises = [
  { name: "Flexiones", cue: "Con rodillas en el piso o normales", dose: "3 × 10" },
  { name: "Sentadillas", cue: "Espalda recta, baja hasta 90°", dose: "3 × 10" },
  { name: "Abdominales", cue: "Sube controlado, sin jalar el cuello", dose: "3 × 10" },
  { name: "Plancha", cue: "Cuerpo recto, abdomen firme", dose: "1 minuto" },
];

const buttonClass = "inline-flex w-fit items-center px-5 py-3 text-base font-bold text-ink transition-colors";
const primaryClass = `${buttonClass} bg-ember hover:bg-chalk focus-visible:bg-chalk`;
const secondaryClass = `${buttonClass} bg-chalk hover:bg-ember focus-visible:bg-ember`;
const linkClass = "text-base text-chalk underline underline-offset-4 hover:text-ember";
const headingClass = "font-display text-4xl font-black uppercase leading-none tracking-tight text-chalk sm:text-5xl";
const cardTitleClass = "font-display text-2xl font-black uppercase tracking-tight text-chalk";

export default function RutinaPage() {
  return (
    <>
      <PageHero
        tag="RUTINA"
        title="Rutina desde cero"
        description="Gratis, en casa y sin equipo. Lunes, miércoles y viernes."
      >
        <div className="mt-6 flex flex-wrap gap-3">
          <TrackedLink
            event={{ name: "cta_click", cta: "intent_services", topic: "rutina" }}
            href="#entrena"
            className={primaryClass}
          >
            Entrena conmigo
          </TrackedLink>
          <TrackedLink
            event={{ name: "cta_click", cta: "intent_social", topic: "rutina" }}
            href="/redes"
            className={secondaryClass}
          >
            Ver mis redes
          </TrackedLink>
        </div>
      </PageHero>

      <section className="pb-14">
        <Container className="flex flex-col gap-6">
          <ol className="grid gap-3 md:grid-cols-2">
            {exercises.map((exercise) => (
              <li key={exercise.name} className="flex items-center justify-between gap-4 bg-ink-raised p-5">
                <div className="min-w-0">
                  <h2 className={cardTitleClass}>{exercise.name}</h2>
                  <p className="mt-1 text-base text-chalk">{exercise.cue}</p>
                </div>
                <p className="shrink-0 whitespace-nowrap font-display text-3xl font-black text-ember">{exercise.dose}</p>
              </li>
            ))}
          </ol>
          <p className="max-w-xl text-lg text-chalk">
            Descansa 60 segundos entre series. Si te sale fácil, súmale 2 repeticiones cada semana.
          </p>
          <p className="text-base text-chalk">
            Por Cristian Barbosa, 4 veces Campeón Nacional de Calistenia,{" "}
            <GoLink slug={goLinks.instagram} className={linkClass}>
              @cristian_barbosa201
            </GoLink>
          </p>
        </Container>
      </section>

      <section id="entrena" className="scroll-mt-24 pb-14">
        <Reveal><Container className="flex flex-col gap-6">
          <Image
            src="/brand/cristian-mountain-flex.jpg"
            alt="Cristian Barbosa mostrando sus brazos en la montaña"
            width={1600}
            height={900}
            sizes="(min-width: 1152px) 1152px, 100vw"
            className="aspect-[4/3] w-full object-cover object-[50%_45%] sm:aspect-[2/1]"
          />
          <h2 className={headingClass}>Entrena conmigo</h2>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-3 bg-ink-raised p-6 sm:p-8">
              <h3 className={cardTitleClass}>Sesión 1:1</h3>
              <p className="text-xl font-bold text-chalk">{formatCents(8_000_000)} · 70 min</p>
              <p className="mb-2 text-base text-chalk">
                Una sesión de calistenia directamente conmigo, a tu nivel. Pagas en línea y cuadramos el día, la hora y el
                lugar por WhatsApp.
              </p>
              <CheckoutLink offerSlug="sesion-1a1-70min" className={`mt-auto ${primaryClass}`}>
                Reservar mi sesión
              </CheckoutLink>
            </div>
            <div className="flex flex-col gap-3 bg-ink-raised p-6 sm:p-8">
              <h3 className={cardTitleClass}>Suscripción</h3>
              <p className="text-xl font-bold text-chalk">{formatCents(2_990_000)} / mes</p>
              <p className="mb-2 text-base text-chalk">
                Entrenamiento semanal, contenido exclusivo, lives y retos por Facebook.
              </p>
              <CheckoutLink offerSlug="facebook-subscription-standard" className={`mt-auto ${primaryClass}`}>
                Suscribirme
              </CheckoutLink>
            </div>
            <div className="flex flex-col gap-3 bg-ink-raised p-6 sm:p-8 md:col-span-2">
              <h3 className={cardTitleClass}>Clase gratis en Medellín</h3>
              <p className="mb-2 text-base text-chalk">Martes de 4 a 6 pm en la Casa de la Juventud.</p>
              <TrackedLink
                event={{ name: "cta_click", cta: "intent_training", topic: "rutina" }}
                href="/entrenar"
                className={secondaryClass}
              >
                Quiero entrenar
              </TrackedLink>
            </div>
          </div>
        </Container></Reveal>
      </section>

      <section className="pb-14">
        <Reveal><Container className="grid gap-6 md:grid-cols-2 md:items-center">
          <Image
            src="/brand/cristian-jose-globo-muerte.jpg"
            alt="Cristian Barbosa con José Miguel, del globo de la muerte, en Támesis"
            width={1200}
            height={1200}
            sizes="(min-width: 768px) 50vw, 100vw"
            className="aspect-square w-full object-cover"
          />
          <div className="flex flex-col items-start gap-4">
            <h2 className={headingClass}>Contrata un show</h2>
            <p className="text-lg text-chalk">
              Calistenia extrema, paradas de manos y fuego, en vivo. Para municipios, colegios, empresas y eventos privados.
            </p>
            <TrackedLink
              event={{ name: "cta_click", cta: "intent_shows", topic: "rutina" }}
              href="/contacto?topic=shows"
              className={primaryClass}
            >
              Cotizar un show
            </TrackedLink>
            <TrackedLink
              event={{ name: "cta_click", cta: "intent_shows", topic: "rutina" }}
              href="/shows"
              className={linkClass}
            >
              Ver los shows
            </TrackedLink>
          </div>
        </Container></Reveal>
      </section>

      <section className="pb-20">
        <Reveal><Container className="grid gap-6 md:grid-cols-2 md:items-center">
          <Image
            src="/rutina/rutina-desde-cero.png"
            alt="Rutina desde cero de Cristian Barbosa: flexiones 3×10, sentadillas 3×10, abdominales 3×10 y plancha 1 minuto."
            width={1080}
            height={1350}
            sizes="(min-width: 768px) 50vw, 100vw"
            className="h-auto w-full"
          />
          <div className="flex flex-col items-start gap-4">
            <h2 className={headingClass}>Guarda la rutina</h2>
            <TrackedLink
              external
              download
              href="/rutina/rutina-desde-cero.png"
              event={{ name: "cta_click", cta: "rutina_download_image", topic: "rutina" }}
              className={secondaryClass}
            >
              Descargar imagen
            </TrackedLink>
            <TrackedLink
              external
              download
              href="/rutina/rutina-desde-cero.pdf"
              event={{ name: "cta_click", cta: "rutina_download_pdf", topic: "rutina" }}
              className={linkClass}
            >
              Descargar PDF
            </TrackedLink>
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-3">
              <TrackedLink
                event={{ name: "cta_click", cta: "intent_services", topic: "rutina" }}
                href="/servicios"
                className={linkClass}
              >
                Todos mis servicios
              </TrackedLink>
              <TrackedLink
                event={{ name: "cta_click", cta: "intent_products", topic: "rutina" }}
                href="/productos"
                className={linkClass}
              >
                Productos
              </TrackedLink>
              <TrackedLink
                event={{ name: "cta_click", cta: "intent_music", topic: "rutina" }}
                href="/musica"
                className={linkClass}
              >
                Música
              </TrackedLink>
            </div>
          </div>
        </Container></Reveal>
      </section>
    </>
  );
}
