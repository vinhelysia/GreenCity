"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import { CITY_ART_COST, PointsBalanceSchema, type PointsBalance } from "@greencity/shared";
import { IconLeaf, IconShieldCheck, IconPoints, IconSparkles } from "./eco-icons";
import { apiFetch } from "@/lib/api";
import { Link } from "@/i18n/routing";

function downloadWallpaper() {
  // Standalone vector artwork, including the skyline and reflected sunlight.
  const svg = document.getElementById("city-art");
  if (!svg) return;
  const art = svg.cloneNode(true) as SVGSVGElement;
  art.removeAttribute("class");
  art.setAttribute("width", "1080");
  art.setAttribute("height", "1920");
  const file = new Blob([new XMLSerializer().serializeToString(art)], { type: "image/svg+xml" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = "GreenCity-Binh-minh.svg";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function CityArt() {
  return <svg id="city-art" aria-hidden="true" viewBox="0 0 270 480" className="w-24 shrink-0 rounded-xl shadow-eco sm:w-32">
    <defs>
      <linearGradient id="dawn" x2="0" y2="1"><stop stopColor="#82c7bd"/><stop offset=".65" stopColor="#fff2b6"/><stop offset="1" stopColor="#ed854d"/></linearGradient>
      <linearGradient id="water" x2="0" y2="1"><stop stopColor="#b7e1b1"/><stop offset="1" stopColor="#348e7f"/></linearGradient>
      <pattern id="windows" width="7" height="9" patternUnits="userSpaceOnUse"><rect width="3" height="5" x="2" y="2" fill="#f7ecac" opacity=".6"/></pattern>
    </defs>
    <path fill="url(#dawn)" d="M0 0h270v480H0z"/>
    <circle cx="147" cy="213" r="85" fill="#ffd87d"/>
    <circle cx="147" cy="213" r="68" fill="#fff6ca"/>
    <path fill="#fff9e2" d="M22 158q10-15 23-10 19-35 42 0 11-4 19 10Zm135 33q5-9 17-7 15-20 31-2 11-7 23 9Z"/>
    <path d="M0 287Q56 218 134 263T270 218V480H0" fill="#8fbe95"/>
    {([[0,235,30],[31,205,18],[53,225,27],[83,238,13],[105,215,22],[132,247,17],[154,230,26],[184,175,23],[213,210,16],[236,236,34]] as const).map(([x,y,w],i) => <g key={x}>
      <rect x={x} y={y} width={w} height={315-y} fill={i%2 ? "#276454":"#53927c"}/>
      <rect x={x} y={y} width={w} height={315-y} fill="url(#windows)"/>
      <rect x={x} y={y-3} width={w} height="4" fill="#b8cd66"/>
    </g>)}
    <path fill="#245f42" d="M0 270Q42 240 93 287T270 253V480H0Z"/>
    <path fill="url(#water)" d="M0 305h270v175H0z"/>
    <path fill="#e8ec9b" d="M80 309h108l-33 4 23 4-60 4 40 4-17 4 25 3-57 5 20-9-43-4 28-6Z"/>
    <path fill="#377e45" d="M0 247Q7 309 112 347L0 374ZM270 281Q225 356 133 362L270 385Z"/>
    <path fill="#164637" d="M0 331Q82 407 270 352V480H0Z"/>
    {[8,35,75,224,248,266].map((x,i) => <g key={x} transform={"translate("+x+" "+(320+(i%3)*27)+")"}>
      <ellipse rx="23" ry="49" fill={i%2 ? "#518c40":"#93bf57"}/>
      <path d="M0 72V-27M0 14l14-16M0 24l-15-18" stroke="#133e31" strokeWidth="3" fill="none"/>
    </g>)}
    <g stroke="#1e5945" strokeWidth="2.5" strokeLinecap="round" fill="none">
      <path d="M134 120q9 0 13 7 3-7 13-8M175 98q7 0 10 5 3-6 11-5M98 105q6 0 9 5 3-5 9-5"/>
    </g>
    <text x="135" y="439" textAnchor="middle" fill="#edffb4" fontFamily="sans-serif" fontWeight="bold" letterSpacing="3" fontSize="12">GREENCITY</text>
  </svg>;
}

export function GreenChallenges({ points, onUpdate }: { points: PointsBalance; onUpdate: (next: PointsBalance) => void }) {
  const en = useLocale() === "en";
  const [step, setStep] = useState<"idle" | "confirm" | "pending" | "done" | "error">("idle");
  const owned = points.entries.some(row => row.reason === "DIGITAL_REWARD");
  const awards = points.entries.filter(entry => entry.delta > 0);
  const goals = [
    { title: en ? "First sale" : "Vòng đời mới", detail: en ? "Complete a sale" : "Hoàn tất một lần bán", href: "/ban-phe-lieu", icon: IconLeaf, progress: awards.filter(e => e.reason === "LISTING_COMPLETED").length, goal: 1 },
    { title: en ? "City guardian" : "Người giữ phố", detail: en ? "Have a report verified" : "Có một báo cáo được duyệt", href: "/dong-gop", icon: IconShieldCheck, progress: awards.filter(e => e.reason === "CLEANUP_VERIFIED").length, goal: 1 },
    { title: en ? "Green champion" : "Đại sứ xanh", detail: en ? "Earn 100 points in total" : "Tích lũy tổng cộng 100 điểm", href: "/diem-thuong", icon: IconPoints, progress: awards.reduce((n,e) => n + e.delta, 0), goal: 100 },
  ] as const;

  async function redeem() {
    setStep("pending");
    const result = await apiFetch<unknown>("/api/points/city-art", { method: "POST" });
    const parsed = result.ok && PointsBalanceSchema.safeParse(result.data);
    if (!parsed || !parsed.success) return setStep("error");
    onUpdate(parsed.data);
    window.dispatchEvent(new Event("greencity:points"));
    setStep("done");
  }

  return <section id="challenges" className="space-y-4">
    <h2 className="font-display text-2xl font-bold tracking-tight">{en ? "Challenges and badges" : "Thử thách và huy hiệu"}</h2>
    <div className="grid min-w-0 gap-3 sm:grid-cols-3">
      {goals.map(({ title, detail, icon: Icon, progress, goal, href }) => {
        const unlocked = progress >= goal;
        return <Link key={title} href={href === "/diem-thuong" ? { pathname: href, hash: "cach-nhan-diem" } : href}
          className="gc-panel gc-lift block min-w-0">
          <div className="flex items-center justify-between">
            <span className={"grid h-12 w-12 place-items-center rounded-full " + (unlocked ? "bg-yellow text-warm-900" : "bg-mint-surface text-primary")}><Icon className="h-7 w-7"/></span>
            <span className="text-xs font-semibold text-primary">{unlocked ? en ? "✓ Earned" : "✓ Đã đạt" : progress + " / " + goal}</span>
          </div>
          <h3 className="mt-4 font-display text-lg font-bold">{title}</h3>
          <p className="mt-1 text-sm text-muted">{detail}</p>
          <progress className="mt-4 block h-2 w-full overflow-hidden rounded-full accent-primary" value={Math.min(progress, goal)} max={goal} aria-label={title}/>
        </Link>;
      })}
    </div>
    <div className="gift-panel relative flex flex-wrap items-center gap-6 overflow-hidden rounded-3xl p-6 text-white sm:p-8">
      <CityArt/>
      <div className="min-w-0 flex-1 basis-56">
        <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#d0f38d]"><IconSparkles className="h-5 w-5"/>{en ? "Digital gift" : "Quà tặng số"}</span>
        <h3 className="mt-2 font-display text-2xl font-bold">{en ? "Dawn over GreenCity" : "Bình minh trên phố"}</h3>
        <p className="mt-2 text-sm leading-6 text-white/90">{en ? "Phone wallpaper · SVG · 1080 × 1920" : "Hình nền điện thoại · SVG · 1080 × 1920"}</p>
        <div className="relative mt-4 flex flex-wrap items-center gap-3" aria-live="polite">
          {owned ? <button className="gc-gift" onClick={downloadWallpaper}>{en ? "Download artwork" : "Tải tranh"}</button>
            : points.balance < CITY_ART_COST ? <p className="font-semibold text-[#d0f38d]">{en ? "Points still needed" : "Cần thêm"} {CITY_ART_COST - points.balance}{en ? "" : " điểm"}</p>
            : step === "confirm" || step === "pending" ? <>
              <p className="w-full text-sm">{en ? "Spend " : "Trừ "}{CITY_ART_COST}{en ? " points to unlock this wallpaper?" : " điểm để mở khóa hình nền này?"}</p>
              <button className="gc-gift" disabled={step === "pending"} onClick={redeem}>{en ? "Confirm" : "Xác nhận"}</button>
              <button className="min-h-11 px-3 text-sm font-medium" disabled={step === "pending"} onClick={() => setStep("idle")}>{en ? "Cancel" : "Hủy"}</button>
            </> : <button className="gc-gift" onClick={() => setStep("confirm")}>{en ? "Redeem for " : "Đổi với "}{CITY_ART_COST}{en ? " points" : " điểm"}</button>}
          {step === "done" && <span role="status" className="celebrate text-sm">{en ? "✓ Art unlocked" : "✓ Đã mở khóa tranh"}</span>}
          {step === "error" && <p role="alert">{en ? "Unable to confirm. Refresh your balance and try again." : "Chưa xác nhận được. Tải lại số dư rồi thử lại."}</p>}
        </div>
      </div>
    </div>
  </section>;
}
