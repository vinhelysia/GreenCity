import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { RECYCLING_POINTS } from "@/data/recycling-points";
import { Link } from "@/i18n/routing";
import { MorphActionLink } from "./morph-icon";

export async function HomeHero() {
  const t = await getTranslations("home");

  return (
    <section aria-labelledby="hero-heading" className="home-hero relative isolate -mt-8 sm:-mt-10">
      <div className="relative z-10 pt-8 sm:pt-10 md:w-[58%] md:py-14 lg:py-[4.5rem]">
        <h1
          id="hero-heading"
          className="font-display text-[clamp(1.5rem,8.5vw,3.5rem)] font-extrabold leading-[1.1] tracking-[-0.045em] text-ink md:text-[clamp(2rem,4.75vw,3.75rem)]"
        >
          {t("heroTitle1")}{" "}
          <span className="block text-primary">
            {t.rich("heroTitle2", {
              warm: (chunks) => (
                <span className="relative inline-block">
                  {chunks}
                  <svg aria-hidden="true" viewBox="0 0 240 16" preserveAspectRatio="none"
                    className="absolute -bottom-[0.16em] left-0 h-[0.26em] w-full fill-[#d99224]">
                    <path d="M2 12Q61 -1 154 3T237 10Q225 11 197 9T70 10L9 15Q-1 16 2 12Z" />
                  </svg>
                </span>
              ),
            })}
          </span>
        </h1>
        <p className="mt-6 max-w-[29rem] text-pretty text-base leading-relaxed text-ink/85 lg:text-lg">
          {t("heroDesc")}
        </p>
        <div className="hero-actions mt-6 flex flex-wrap items-center gap-2 sm:gap-4">
          <MorphActionLink icon="package" href="/ban-phe-lieu"
            className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-sm font-semibold text-white hover:bg-primary-hover sm:px-5 lg:text-base">
            <span>{t("sellAction")}</span>
          </MorphActionLink>
          <MorphActionLink icon="pin" href="/dong-gop"
            className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-md border border-primary/40 bg-white/50 px-3 text-sm font-semibold text-primary-hover hover:border-primary hover:bg-white sm:px-5 lg:text-base">
            <span>{t("reportAction")}</span>
          </MorphActionLink>
        </div>
      </div>
      <div className="home-skyline">
        <Image
          src="/eco-city-hero.png" alt="" fill priority quality={88}
          sizes="(min-width: 1180px) 1180px, 100vw"
          className="home-hero-image object-cover object-right-bottom"
        />
        <Link href={{ pathname: "/thung-rac", hash: "map" }} className="city-pin">
          <svg aria-hidden="true" viewBox="0 0 40 50" width="36" height="45" className="shrink-0">
            <path fill="#0b684a" stroke="white" strokeWidth="2.5" d="M20 2A18 18 0 0 0 2 20Q2 30 20 48 38 30 38 20A18 18 0 0 0 20 2Z" />
            <path fill="#dcfa90" d="M11 25Q7 11 31 10 30 31 15 28l10-12Z" />
          </svg>
          <span className="rounded bg-white px-3 py-2 text-xs font-bold text-primary-hover shadow-sm underline-offset-4 sm:text-sm">
            {t("mapLink", { count: RECYCLING_POINTS.length })}
          </span>
        </Link>
      </div>
    </section>
  );
}
