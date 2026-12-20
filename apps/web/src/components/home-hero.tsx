import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/routing";
import { IconRecycle } from "./eco-icons";
import { MorphActionLink } from "./morph-icon";

/**
 * Opening hero section — Server Component.
 * Proposition over a decorative eco-city panorama.
 * Exact H1 slogan:
 * - VI: "Rác có người mua! Người báo điểm rác!"
 * - EN: "Scrap finds a buyer! Report illegal dumping!"
 */
export async function HomeHero() {
  const t = await getTranslations("home");
  const en = (await getLocale()) === "en";

  return (
    <section
      aria-labelledby="hero-heading"
      className="home-hero relative isolate min-w-0 overflow-hidden bg-[#eff4e7]"
    >
      <div className="relative z-10 min-w-0 px-5 pt-7 sm:px-8 sm:pt-10 md:w-[62%] md:pb-9 lg:px-12 lg:py-14">
        <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/65 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.12em] text-primary">
          <IconRecycle className="h-5 w-5 shrink-0" />
          {t("heroTag")}
        </p>

        <h1
          id="hero-heading"
          className="font-display text-[clamp(1.45rem,7.3vw,2.75rem)] font-extrabold leading-[1.12] tracking-[-0.04em] text-ink md:text-[clamp(2rem,4.35vw,3.4rem)]"
        >
          {t("heroTitle1")}{" "}
          <span className="block text-primary">
            {t.rich("heroTitle2", {
              warm: (chunks) => <span className="underline decoration-yellow decoration-[0.09em] underline-offset-[0.1em]">{chunks}</span>,
            })}
          </span>
        </h1>

        <p className="mt-4 max-w-md text-pretty text-sm leading-relaxed text-muted sm:text-base lg:text-lg">
          {t("heroDesc")}
        </p>

        <div className="hero-actions mt-6 flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
          <MorphActionLink
            icon="package"
            href="/ban-phe-lieu"
            className="inline-flex min-h-12 grow items-center justify-center gap-1.5 rounded-lg bg-primary px-2 py-3 text-sm font-semibold text-white transition-colors hover:bg-primary-hover sm:grow-0 sm:px-5 lg:text-base"
          >
            <span>{t("sellAction")}</span>
          </MorphActionLink>
          <MorphActionLink
            icon="pin"
            href="/dong-gop"
            className="inline-flex min-h-12 grow items-center justify-center gap-1.5 rounded-lg border border-edge bg-card px-2 py-3 text-sm font-semibold text-ink transition-colors hover:border-primary hover:text-primary sm:grow-0 sm:px-5 lg:text-base"
          >
            <span>{t("reportAction")}</span>
          </MorphActionLink>
        </div>
        <MorphActionLink
          icon="store"
          href="/cho-online"
          className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-primary underline-offset-4 hover:text-primary-hover hover:underline"
        >
          <span>{t("exploreMarketplace")}</span>
        </MorphActionLink>
      </div>
      <div className="relative -mt-4 h-[clamp(11rem,54vw,17rem)] md:absolute md:inset-0 md:mt-0 md:h-auto">
        <Image
          src="/eco-city-hero.png"
          alt=""
          fill
          priority
          quality={88}
          sizes="(max-width: 1152px) 100vw, 1104px"
          className="home-hero-image object-cover"
        />
        <Link href="/thung-rac" aria-label={en ? "Find a recycling point" : "Tìm điểm tái chế"} className="city-pin">
          <svg aria-hidden="true" viewBox="0 0 52 62" width="44" height="52">
            <path fill="#0b684a" stroke="white" strokeWidth="3" d="M26 2A24 24 0 0 0 2 26Q2 40 26 60 50 40 50 26A24 24 0 0 0 26 2Z"/>
            <path fill="#dcfa90" d="M15 32Q10 15 40 13 39 40 20 36l13-15Z"/>
          </svg>
        </Link>
      </div>
    </section>
  );
}
