"use client";

import { useTranslations } from "next-intl";
import { EcoMorphIcon, MORPH_PATHS } from "./morph-icon";

export function HomeLoop() {
  const tHome = useTranslations("home");

  const stages = [
    { n: 1, icon: MORPH_PATHS.price, title: tHome("step1Title"), body: tHome("step1Desc") },
    { n: 2, icon: MORPH_PATHS.camera, title: tHome("step2Title"), body: tHome("step2Desc") },
    { n: 3, icon: MORPH_PATHS.quote, title: tHome("step3Title"), body: tHome("step3Desc") },
    { n: 4, icon: MORPH_PATHS.truck, title: tHome("step4Title"), body: tHome("step4Desc") },
    { n: 5, icon: MORPH_PATHS.points, title: tHome("step5Title"), body: tHome("step5Desc") },
  ];

  return (
    <ol className="mt-4 divide-y divide-rule">
      {stages.map((stage) => (
        <li key={stage.n} className="grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-1 py-3 sm:grid-cols-[auto_10rem_1fr]">
          <EcoMorphIcon icon={stage.icon} className="mt-0.5 h-5 w-5 text-primary" />
          <h3 className="text-sm font-bold leading-6 text-ink">{stage.title}</h3>
          <p className="col-start-2 text-sm leading-6 text-muted sm:col-start-auto">{stage.body}</p>
        </li>
      ))}
    </ol>
  );
}
