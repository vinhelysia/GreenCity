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
  const tools = [
    ["/thung-rac", "map", scenes[0], en ? "Recycling map" : "Bản đồ tái chế",
      en ? "Find a drop-off point or check local dumping reports." : "Tìm nơi nhận đồ tái chế và xem các điểm rác đã xác minh."],
    ["/thung-rac", "route", scenes[3], en ? "Plan a collection route" : "Lập lộ trình thu gom",
      en ? "Choose a starting point and the stops you want to visit." : "Chọn nơi xuất phát và các điểm cần ghé trên đường."],
    ["/tai-khoan", "statement", scenes[1], en ? "Receipts and payments" : "Đối soát giao dịch",
      en ? "Check what you paid or received for each order." : "Xem số tiền đã trả hoặc đã nhận trên từng biên nhận."],
    ["/diem-thuong", "challenges", scenes[2], en ? "Challenges and badges" : "Thử thách và huy hiệu",
      en ? "See how close you are to your next badge." : "Xem bạn còn cần làm gì để nhận huy hiệu tiếp theo."],
  ] as const;

  return (
    <section aria-labelledby="green-tools" className="min-w-0 lg:border-l lg:border-rule lg:pl-12">
      <h2 id="green-tools" className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
        {en ? "Tools" : "Công cụ"}
      </h2>
      <ul className="mt-2 divide-y divide-rule">
        {tools.map(([pathname, hash, scene, title, detail]) => (
          <li key={hash}>
            <Link href={{ pathname, hash }} className="green-tool group flex items-center gap-3 py-4 sm:gap-4">
              <svg aria-hidden="true" viewBox="0 0 120 100" className="w-14 shrink-0 sm:w-16">{scene}</svg>
              <div className="flex-1">
                <h3 className="font-display text-lg font-bold leading-tight tracking-tight group-hover:text-primary">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{detail}</p>
              </div>
              <IconArrowRight className="h-4 w-4 shrink-0 text-primary" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
