import type { Metadata } from "next";
import Image from "next/image";
import type { ReactNode } from "react";
import { Container } from "@/components/ui/Container";
import { GoLink } from "@/components/ui/GoLink";
import { LinkIcon } from "@/components/ui/LinkIcon";
import { TrackedLink } from "@/components/ui/TrackedLink";
import { ambassadorships, collabVideos, featuredSong, goLinks, navItems } from "@/config/site";
import { InstagramEmbed } from "@/components/ui/InstagramEmbed";
import { buildMetadata } from "@/lib/seo";
import { getPool } from "@/server/db/pool";
import { listActiveSocialProfiles } from "@/server/db/repositories/socialProfile";
import type { SocialProfile } from "@/types/crm";

export const metadata: Metadata = buildMetadata({
  title: "Redes y contacto",
  description:
    "Clases personalizadas, shows en vivo, música y todas las redes oficiales de Cristian Barbosa, 4 veces campeón nacional de calistenia.",
  path: "/redes",
});

// This route queries the database directly (unlike the shared Header/Footer,
// which stay static — see docs/SOCIAL_ROUTING.md for why) since it's the
// one page whose entire purpose is presenting social_profile fully.
export const dynamic = "force-dynamic";

/**
 * /redes doubles as Cristian's link-in-bio page (the URL in his Instagram/
 * TikTok bios, 2026-10-07), so it's ordered by what he wants people to do
 * first — WhatsApp contact, then training, shows, music, the free
 * community — and only then the full list of channels. Destinations still
 * come only from social_profile (via GoLink) and navItems (via
 * TrackedLink); this page decides order and copy, never URLs. A featured
 * slot whose profile is inactive simply doesn't render.
 */

const TOPIC = "redes";

function route(intentId: string) {
  const item = navItems.find((nav) => nav.intentId === intentId);
  if (!item) throw new Error(`navItems has no route with intentId ${intentId}`);
  return item;
}

const mainClass =
  "flex items-center justify-center gap-3 bg-ink-raised p-4 font-display text-xl font-black uppercase tracking-tight text-chalk transition-colors hover:text-ember";

const cardClass =
  "group flex items-center gap-4 bg-ink-raised p-4 transition-colors hover:bg-steel-dim/30";

function CardBody({ icon, title, detail }: { icon: string; title: string; detail: string }) {
  return (
    <>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center bg-ink text-chalk group-hover:text-ember">
        <LinkIcon name={icon} />
      </span>
      <span className="min-w-0">
        <span className="block font-display text-lg font-black uppercase leading-tight tracking-tight text-chalk">
          {title}
        </span>
        <span className="block text-base text-steel">{detail}</span>
      </span>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-base text-ember">{title}</h2>
      <div className="mt-3 grid gap-3">{children}</div>
    </section>
  );
}

export default async function RedesPage() {
  const profiles = await listActiveSocialProfiles(getPool());
  const bySlug = new Map(profiles.map((profile) => [profile.slug, profile]));
  const inCategory = (category: string) => profiles.filter((profile) => profile.category === category);

  const whatsapp = bySlug.get(goLinks.whatsappCommercial);
  const subscription = bySlug.get(goLinks.facebookSubscription);
  const freeCommunity = [goLinks.whatsappCommunity, goLinks.instagramCommunity]
    .map((slug) => bySlug.get(slug))
    .filter((profile): profile is SocialProfile => profile !== undefined);
  const socials = inCategory("social");
  const support = inCategory("support");

  const training = route("intent_training");
  const shows = route("intent_shows");
  // The rest of the universe, for "Conoce mi universo": every nav route
  // this page doesn't already feature above (coaching is /entrenar again,
  // redes is this page).
  const agenda = route("intent_events");
  const instagram = bySlug.get(goLinks.instagram);
  const featured = new Set([training, shows, agenda, route("intent_coaching"), route("intent_social")]);
  const universe = navItems.filter((item) => !featured.has(item));

  return (
    <Container className="py-12 sm:py-16">
      <div className="mx-auto max-w-xl">
      <header className="flex flex-col items-center text-center">
        <Image
          src="/brand/cristian-hero-02.jpg"
          alt="Cristian Barbosa"
          width={88}
          height={88}
          priority
          className="h-22 w-22 rounded-full object-cover bg-ink-raised"
        />
        <h1 className="mt-4 font-display text-4xl font-black uppercase leading-none tracking-tight text-chalk">
          Cristian Barbosa
        </h1>
        <p className="mt-3 text-base text-chalk">Campeón nacional · Artista · Entretenimiento</p>
        <p className="mt-1 text-base text-steel">4 veces Campeón Nacional de Calistenia en Colombia</p>
      </header>

      {/* Link-in-bio top block (Cristian's mockup, 2026-12-12): the song
          being promoted as the one big button, then three short actions,
          then everything else below. */}
      <nav aria-label="Lo principal" className="mt-8 grid gap-3">
        <TrackedLink
          event={{ name: "cta_click", cta: featuredSong.cta, topic: TOPIC }}
          href={featuredSong.url}
          external
          className="group flex items-center gap-4 bg-ember p-3 pr-5 text-ink transition-colors hover:bg-rust"
        >
          <span className="relative h-20 w-28 shrink-0 overflow-hidden bg-ink">
            <Image
              src={featuredSong.cover}
              alt={`Portada del video de ${featuredSong.title}`}
              fill
              unoptimized
              priority
              sizes="112px"
              className="object-cover"
            />
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ember text-ink">
                <svg viewBox="0 0 24 24" aria-hidden="true" className="ml-0.5 h-5 w-5 fill-current">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
            </span>
          </span>
          <span className="min-w-0">
            <span className="block font-display text-2xl font-black uppercase leading-none tracking-tight">
              Escucha mi canción {featuredSong.title.replace(/^El /, "")}
            </span>
            <span className="mt-1 block text-base font-medium">Ven y escúchala · clip en YouTube</span>
          </span>
        </TrackedLink>
        {instagram ? (
          <GoLink slug={instagram.slug} className={mainClass}>
            <LinkIcon name="instagram" className="h-6 w-6 shrink-0" />
            Sígueme en Instagram
          </GoLink>
        ) : null}
        <TrackedLink
          event={{ name: "cta_click", cta: agenda.intentId, topic: TOPIC }}
          href={agenda.href}
          className={mainClass}
        >
          <LinkIcon name="show" className="h-6 w-6 shrink-0" />
          Mira mis mejores shows
        </TrackedLink>
        <TrackedLink
          event={{ name: "cta_click", cta: shows.intentId, topic: TOPIC }}
          href={shows.href}
          className={mainClass}
        >
          <LinkIcon name="home" className="h-6 w-6 shrink-0" />
          Contrataciones y eventos
        </TrackedLink>
      </nav>

      {whatsapp ? (
        <GoLink
          slug={whatsapp.slug}
          className="mt-8 flex items-center gap-4 bg-ember p-5 text-ink transition-colors hover:bg-rust"
        >
          <LinkIcon name="whatsapp" className="h-8 w-8 shrink-0" />
          <span>
            <span className="block font-display text-xl font-black uppercase leading-tight tracking-tight">
              Escríbeme por WhatsApp
            </span>
            <span className="block text-base font-medium">Valoración gratis · clases, shows o dudas</span>
          </span>
        </GoLink>
      ) : null}

      <Section title="Entrena conmigo">
        <TrackedLink
          event={{ name: "cta_click", cta: training.intentId, topic: TOPIC }}
          href={training.href}
          className={cardClass}
        >
          <CardBody
            icon="training"
            title="Clases personalizadas"
            detail="A domicilio en Envigado y Medellín, a tu ritmo"
          />
        </TrackedLink>
        {subscription ? (
          <GoLink slug={subscription.slug} className={cardClass}>
            <CardBody icon="facebook" title={subscription.label} detail="Suscripción exclusiva en Facebook" />
          </GoLink>
        ) : null}
      </Section>

      {/* Collab reels (2026-10-11): social proof right after the main
          buttons, never above them — the iframes are lazy and sit below
          the fold, so the buttons load first in Instagram's browser. */}
      {collabVideos.length > 0 ? (
        <section className="mt-10">
          <h2 className="text-base text-ember">
            Con {collabVideos.map((video) => video.creator).join(" y ")}
          </h2>
          <div className={`mt-3 grid gap-4 ${collabVideos.length > 1 ? "sm:grid-cols-2" : ""}`}>
            {collabVideos.map((video) => (
              <InstagramEmbed key={video.url} url={video.url} title={`Cristian Barbosa con ${video.creator}`} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-10">
        <h2 className="text-base text-ember">Conoce mi universo</h2>
        <TrackedLink
          event={{ name: "cta_click", cta: "redes_home", topic: TOPIC }}
          href="/"
          className={`mt-3 ${cardClass}`}
        >
          <CardBody
            icon="home"
            title="Entra a mi sitio web"
            detail="Mi historia, shows realizados, productos y todo lo demás"
          />
        </TrackedLink>
        <ul className="mt-3 grid grid-cols-2 gap-3">
          {universe.map((item) => (
            <li key={item.href}>
              <TrackedLink
                event={{ name: "cta_click", cta: item.intentId, topic: TOPIC }}
                href={item.href}
                className="flex h-full items-center justify-center bg-ink-raised p-3 text-center font-display text-base font-black uppercase tracking-tight text-chalk transition-colors hover:text-ember"
              >
                {item.label}
              </TrackedLink>
            </li>
          ))}
        </ul>
      </section>

      <Section title="Embajador de marca">
        {ambassadorships.map((brand) => (
          <TrackedLink
            key={brand.name}
            event={{ name: "cta_click", cta: brand.cta, topic: TOPIC }}
            href={brand.url}
            external
            className={cardClass}
          >
            <CardBody icon={brand.platform} title={brand.name} detail={brand.detail} />
          </TrackedLink>
        ))}
      </Section>

      {freeCommunity.length > 0 ? (
        <Section title="Comunidad gratis">
          {freeCommunity.map((profile) => (
            <GoLink key={profile.id} slug={profile.slug} className={cardClass}>
              <CardBody
                icon={profile.platform}
                title={profile.label}
                detail={profile.platform === "whatsapp" ? "Tips, retos y novedades, gratis" : "La comunidad que entrena conmigo"}
              />
            </GoLink>
          ))}
        </Section>
      ) : null}

      {socials.length > 0 ? (
        <section className="mt-10">
          <h2 className="text-base text-ember">Sígueme</h2>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {socials.map((profile) => (
              <li key={profile.id}>
                <GoLink
                  slug={profile.slug}
                  className="group flex h-full flex-col items-center gap-2 bg-ink-raised p-4 text-center transition-colors"
                >
                  <LinkIcon name={profile.platform} className="h-7 w-7 text-chalk group-hover:text-ember" />
                  <span className="text-base text-chalk">{profile.label}</span>
                </GoLink>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {support.length > 0 ? (
        <Section title="Apóyame">
          {support.map((profile) => (
            <GoLink key={profile.id} slug={profile.slug} className={cardClass}>
              <CardBody
                icon={profile.platform === "paypal" ? "paypal" : "support"}
                title={profile.label}
                detail="Aporte voluntario para seguir creando"
              />
            </GoLink>
          ))}
        </Section>
      ) : null}
      </div>
    </Container>
  );
}
