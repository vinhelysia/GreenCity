import { Link } from "@/i18n/routing";
import { IconArrowRight } from "./eco-icons";

const scenes = [
  <g key="map">
    <path d="M11 34 42 23l35 11 31-12v59L77 93 42 81 11 93Z" fill="#fffefa" />
    <path d="m42 23 35 11v59L42 81Z" fill="#b7e7cb"/>
    <path d="m12 67 30-11 34 13 31-12 M42 24v57m35-46v57" stroke="#4da886" strokeWidth="2" fill="none"/>
    <path d="M25 77Q38 46 67 66T96 41" fill="none" stroke="#165942" strokeWidth="3" strokeDasharray="3 6" strokeLinecap="round"/>
    <path d="M63 4a22 22 0 0 0-22 22q0 15 22 37 22-22 22-37A22 22 0 0 0 63 4" fill="#087456"/>
    <circle cx="63" cy="26" r="9" fill="#f3ffcc"/>
  </g>,
  <g key="pay">
    <g transform="rotate(-12 60 50)">
      <rect x="10" y="18" rx="9" width="92" height="60" fill="#167454"/>
      <path d="M10 30h92v12H10z" fill="#0c473a"/>
      <path d="M23 61h27" stroke="#eeffb9" strokeWidth="5" strokeLinecap="round"/>
      <rect x="58" y="57" width="12" height="8" rx="2" fill="#ffd65a"/>
    </g>
    <circle cx="85" cy="69" r="24" fill="#fffdf7"/>
    <circle cx="85" cy="69" r="19" fill="#ffb03c"/>
    <path d="m76 69 6 6 12-13" stroke="#573613" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
  </g>,
  <g key="award">
    <path d="M39 51 23 96l20-7 13 9 10-43M80 49l16 46-19-5-13 8-10-43" fill="#126950"/>
    <circle cx="60" cy="40" r="35" fill="#e8951e"/>
    <circle cx="60" cy="37" r="34" fill="#ffca44"/>
    <circle cx="60" cy="37" r="26" fill="#fff0af" stroke="#eaa11c" strokeWidth="2"/>
    <path d="M45 48Q33 23 78 19q2 41-27 33l17-22Z" fill="#198357"/>
    <path d="m16 20 3 7 7 3-7 3-3 7-3-7-7-3 7-3Zm84 20 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="#fff"/>
  </g>,
  <g key="truck">
    <circle cx="77" cy="33" r="27" fill="#fff9ec"/>
    <path d="M13 38h62v38H13z" fill="#138557"/>
    <path d="M75 46h20l16 19v11H75" fill="#f8ac35"/>
    <path d="M81 51h12l9 12H81z" fill="#184e44"/>
    <path d="M7 75h106v6H7z" fill="#104737"/>
    {[30,91].map(x=><g key={x}><circle cx={x} cy="80" r="12" fill="#123e32"/><circle cx={x} cy="80" r="5" fill="#fff7dc"/></g>)}
    <path d="M33 63q-5-16 24-18-1 25-19 21l11-13Z" fill="#dbf68f"/>
    <path d="M9 29Q38-1 72 21" stroke="#165942" fill="none" strokeWidth="3" strokeDasharray="3 6" strokeLinecap="round"/>
    <circle cx="73" cy="21" r="5" fill="#e56528"/>
  </g>,
];

export function GreenTools({ en }: { en: boolean }) {
  const cards = [
    ["/thung-rac", "map", en ? "Environmental map" : "Bản đồ môi trường",
      en ? "Locate recycling points and areas with verified dumping reports." : "Tìm nơi nhận đồ tái chế và xem khu vực có báo cáo rác đã xác minh.", en ? "View map" : "Mở bản đồ"],
    ["/tai-khoan", "statement", en ? "Payments" : "Thanh toán",
      en ? "Review receipts for scrap sales, purchases and your Buyer Pass." : "Đối soát tiền mua bán phế liệu, phí gói và điểm nhận từ từng giao dịch.", en ? "View statement" : "Xem đối soát"],
    ["/diem-thuong", "challenges", en ? "Green rewards" : "Điểm thưởng xanh",
      en ? "Complete challenges, earn badges and spend points on digital art." : "Hoàn thành thử thách, nhận huy hiệu và đổi điểm lấy tranh số.", en ? "See challenges" : "Xem thử thách"],
    ["/thung-rac", "route", en ? "Smart collection" : "Thu gom thông minh",
      en ? "Choose a start and plan a short route between collection points." : "Chọn nơi xuất phát để sắp xếp các điểm thu gom gần nhau trên cùng một tuyến.", en ? "Plan a route" : "Lập lộ trình"],
  ] as const;
  return (
    <section aria-labelledby="green-tools" className="min-w-0">
      <h2 id="green-tools" className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
        {en ? "Explore GreenCity" : "Khám phá GreenCity"}
      </h2>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([pathname, hash, title, detail, action], i) => (
          <Link key={hash} href={{ pathname, hash }} className="green-tool group relative flex min-w-0 flex-col rounded-3xl p-5">
            <svg aria-hidden="true" viewBox="0 0 120 100" className="mb-4 h-20 w-24 self-start">{scenes[i]}</svg>
            <h3 className="font-display text-lg font-extrabold leading-tight tracking-tight">{title}</h3>
            <p className="mb-5 mt-2 text-sm leading-relaxed text-ink/90">{detail}</p>
            <span className="mt-auto flex items-center gap-2 text-sm font-bold">{action}<IconArrowRight className="h-4 w-4"/></span>
          </Link>
        ))}
      </div>
    </section>
  );
}
