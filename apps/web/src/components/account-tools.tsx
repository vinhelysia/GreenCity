"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useLocale } from "next-intl";
import { ProjectShowcaseSchema, StatementSchema, type ProjectShowcase, type Statement } from "@greencity/shared";
import { apiFetch, uploadMedia, mediaUrl } from "@/lib/api";
import { formatDate, formatVnd } from "@/lib/format";
import { IconChevronDown, IconCity, IconShieldCheck } from "./eco-icons";

function Panel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const Icon = id === "statement" ? IconShieldCheck : IconCity;
  useEffect(() => {
    const panel = document.getElementById(id);
    function follow() {
      if (location.hash === "#" + id && panel instanceof HTMLDetailsElement) {
        panel.open = true;
        panel.scrollIntoView({ block: "start" });
      }
    }
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [id]);
  return <details id={id} className="gc-panel group" onToggle={e => { if (e.currentTarget.open) setLoaded(true); }}>
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 font-display text-lg font-bold tracking-tight">
      <Icon className="h-6 w-6 shrink-0 text-primary"/>{title}
      <IconChevronDown className="ml-auto h-5 w-5 shrink-0 transition-transform group-open:rotate-180"/>
    </summary>
    {loaded && <div className="gc-reveal mt-4 border-t border-rule pt-4">{children}</div>}
  </details>;
}

export function AccountTools() {
  const en = useLocale() === "en";
  return <div className="grid min-w-0 gap-3">
    <Panel title={en ? "Payment statement" : "Đối soát giao dịch"} id="statement"><PaymentStatement /></Panel>
    <Panel title={en ? "My project photos and videos" : "Ảnh và video dự án của tôi"} id="showcase"><Showcase /></Panel>
  </div>;
}

function PaymentStatement() {
  const locale = useLocale();
  const en = locale === "en";
  const [rows, setRows] = useState<Statement | null>();
  const [run, setRun] = useState(0);
  const labels = { SALE: en ? "Sales" : "Bán phế liệu", PURCHASE: en ? "Purchases" : "Mua phế liệu", PASS: en ? "Buyer Pass" : "Phí gói người mua" };
  useEffect(() => {
    let stopped = false;
    void apiFetch<unknown>("/api/account/statement", { cache: "no-store" }).then(result => {
      const parsed = result.ok && StatementSchema.safeParse(result.data);
      if (!stopped) setRows(parsed && parsed.success ? parsed.data : null);
    });
    return () => { stopped = true; };
  }, [run]);
  if (rows === undefined) return <div className="skeleton h-24"/>;
  if (!rows) return <button type="button" className="gc-action" onClick={() => setRun(n => n + 1)}>{en ? "Retry statement" : "Tải lại đối soát"}</button>;
  if (!rows.length) return <p className="text-sm text-muted">{en ? "No settled transactions yet." : "Bạn chưa có giao dịch đã thanh toán."}</p>;

  function download(entries: Statement) {
    const header = en ? ["Date (UTC)", "ID", "Type", "VND", "Points"] : ["Thời điểm (UTC)", "Mã giao dịch", "Loại", "VND", "Điểm"];
    const csv = [header, ...entries.map(r => [r.date, r.id, labels[r.kind], r.amount, r.points])]
      .map(row => row.map(cell => '"' + String(cell).replace(/"/g, '""').replace(/^[=+@-]/, "'$&") + '"').join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    a.download = "GreenCity-" + new Date().toISOString().slice(0, 10) + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return <div className="min-w-0 space-y-4">
    <p className="text-sm text-muted">{en ? "Up to 100 recent settled transactions. Only confirmed amounts and points are included." : "Tối đa 100 giao dịch đã thanh toán gần nhất. Số tiền và điểm thưởng tính theo biên nhận đã xác nhận."}</p>
    <dl className="grid gap-2 sm:grid-cols-3">
      {(["SALE","PURCHASE","PASS"] as const).map(kind => <div key={kind} className="rounded-xl bg-mint-surface p-4">
        <dt className="text-sm font-medium">{labels[kind]}</dt>
        <dd className="mt-2 font-display text-xl font-bold text-primary [overflow-wrap:anywhere]">{formatVnd(rows.filter(row => row.kind === kind).reduce((sum, row) => sum + row.amount, 0), locale)}</dd>
      </div>)}
    </dl>
    <ul className="max-h-80 divide-y divide-rule overflow-y-auto">
      {rows.map(r => <li key={r.kind+r.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
        <span className="min-w-0 [overflow-wrap:anywhere]"><strong>{labels[r.kind]}</strong> · {formatDate(r.date, locale)}<small className="block text-muted">{r.id}</small></span>
        <span className="font-semibold tabular-nums">{formatVnd(r.amount, locale)} {r.points > 0 && <span className="text-primary"> · +{r.points} {en ? "pts" : "điểm"}</span>}</span>
      </li>)}
    </ul>
    <button className="gc-action" type="button" onClick={() => download(rows)}>{en ? "Download CSV" : "Tải bảng đối soát CSV"}</button>
  </div>;
}

function Showcase() {
  const en = useLocale() === "en";
  const [draft, setDraft] = useState<ProjectShowcase>();
  const [saved, setSaved] = useState<ProjectShowcase>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [run, setRun] = useState(0);
  const [drag, setDrag] = useState(false);
  const [caption, setCaption] = useState("");
  const error = en ? "Could not save. Check the files and try again." : "Chưa lưu được. Kiểm tra tệp rồi thử lại.";
  const remove = en ? "Remove" : "Gỡ";
  const dirty = draft && JSON.stringify(saved) !== JSON.stringify(draft);

  useEffect(() => {
    let stopped = false;
    setFailed(false);
    void apiFetch<unknown>("/api/account/showcase", { cache: "no-store" }).then(result => {
      if (stopped) return;
      const parsed = result.ok && ProjectShowcaseSchema.safeParse(result.data);
      if (!parsed || !parsed.success) return setFailed(true);
      setDraft(parsed.data);
      setSaved(parsed.data);
    });
    return () => { stopped = true; };
  }, [run]);

  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy, dirty]);

  function edit(data: ProjectShowcase) {
    setMessage("");
    setDraft(data);
  }

  async function save(data: ProjectShowcase, uploading = false) {
    const parsed = ProjectShowcaseSchema.safeParse(data);
    if (!parsed.success) return setMessage(en ? "Give each video a title and a valid HTTPS link." : "Nhập tiêu đề và liên kết HTTPS hợp lệ cho mỗi video.");
    setBusy(true);
    setMessage("");
    const response = await apiFetch<unknown>("/api/account/showcase", { method: "POST", body: JSON.stringify(parsed.data) });
    setBusy(false);
    if (!response.ok) return setMessage(response.status === 409
      ? (en ? "Another tab saved changes. Reload this page before editing." : "Một thẻ khác vừa lưu hồ sơ. Tải lại trang trước khi chỉnh tiếp.")
      : error);
    const updated = ProjectShowcaseSchema.safeParse(response.data);
    if (!updated.success) return setMessage(error);
    setSaved(updated.data);
    // Auto-saving photos must preserve any unfinished video in the editor.
    setDraft(prev => uploading && prev ? { ...updated.data, videos: prev.videos } : updated.data);
  }

  async function upload(files: File[]) {
    if (!files.length || !draft || !saved || busy) return;
    if (files.length + draft.images.length > 5 || files.some(file =>
      !["image/png","image/jpeg","image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024)) {
      return setMessage(en ? "Choose up to 5 PNG, JPEG or WebP images, each up to 2 MB." : "Chọn tối đa 5 ảnh PNG, JPEG hoặc WebP, mỗi ảnh tối đa 2 MB.");
    }
    setBusy(true);
    setMessage("");
    const images = [...draft.images];
    for (const file of files) {
      const result = await uploadMedia(file);
      if (!result.ok || result.data.byteSize > 2 * 1024 * 1024) {
        setDraft({ ...draft, images });
        setBusy(false);
        setMessage(error);
        return;
      }
      images.push({ id: result.data.id, caption });
    }
    setDraft({ ...draft, images });
    await save({ ...saved, images }, true);
  }

  if (failed) return <button type="button" className="gc-action" onClick={() => setRun(n => n + 1)}>{en ? "Reload draft" : "Tải lại hồ sơ"}</button>;
  if (!draft) return <div className="skeleton h-32"/>;

  const { images, videos } = draft;
  return <form className="min-w-0 text-sm" onSubmit={e => { e.preventDefault(); void save(draft); }}>
    <p className="mb-4 text-muted">{en ? "Private draft. Photos save on upload. Save other changes below. Removing a photo detaches it from this draft." : "Hồ sơ riêng tư. Ảnh mới được lưu ngay khi tải lên. Bấm lưu sau khi sửa nội dung. Gỡ ảnh chỉ xóa liên kết khỏi hồ sơ."}</p>
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <label className="block font-bold">{en ? "Default caption" : "Chú thích mặc định"}
        <input className="gc-input mt-2" maxLength={160} value={caption} onChange={e => setCaption(e.target.value)} placeholder={en ? "Optional" : "Không bắt buộc"}/>
      </label>
      <label className={"block cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center " + (drag ? "border-primary bg-primary-soft" : "border-primary/40 bg-mint-surface")}
        onDragOver={e => {e.preventDefault(); setDrag(true);}} onDragLeave={() => setDrag(false)}
        onDrop={e => {e.preventDefault(); setDrag(false); void upload(Array.from(e.dataTransfer.files));}}>
        <strong className="block text-base text-primary">{en ? "Choose or drop photos" : "Chọn hoặc kéo thả ảnh"} · {images.length}/5</strong>
        <span className="mt-1 block text-xs">PNG, JPG, WebP · ≤ 2 MB</span>
        <input type="file" multiple accept="image/png,image/jpeg,image/webp" disabled={images.length >= 5}
          className="mt-3 w-full max-w-xs text-xs file:mr-2 file:min-h-11 file:rounded-lg file:border-0 file:bg-primary file:px-4 file:text-white"
          onChange={e => {void upload(Array.from(e.target.files ?? [])); e.target.value = "";}}/>
      </label>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {images.map((img, i) => <div key={img.id} className="gc-reveal min-w-0 rounded-xl border border-edge p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mediaUrl("/media/" + img.id + "/content")} alt={img.caption || (en ? "Project photo" : "Ảnh dự án")} className="aspect-video w-full rounded-lg bg-paper object-contain"/>
          <label className="mt-2 block text-xs font-semibold">{en ? "Caption" : "Chú thích ảnh"} {i+1}
            <input className="gc-input mt-1" maxLength={160} value={img.caption} onChange={e => edit({ ...draft, images: images.map(p => p === img ? { ...p, caption: e.target.value } : p) })}/>
          </label>
          <button type="button" className="min-h-11 text-sm font-semibold text-coral" onClick={() => edit({ ...draft, images: images.filter(p => p !== img) })}>{remove} {en ? "photo" : "ảnh"} {i+1}</button>
        </div>)}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>Video · {videos.length}/5</strong>
        <button type="button" disabled={videos.length >= 5} className="gc-add inline-flex min-h-11 items-center gap-2 rounded-full border border-edge px-3 font-bold text-primary disabled:opacity-50" onClick={() => edit({ ...draft, videos: [...videos, { title: "", url: "", description: "" }] })}>
          <span aria-hidden="true" className="grid h-6 w-6 place-items-center rounded-full bg-primary text-lg text-white">+</span>
          {en ? "Add video" : "Thêm video"}
        </button>
      </div>
      {videos.map((video, i) => <div key={i} className="gc-reveal grid min-w-0 gap-3 rounded-xl bg-paper p-4 md:grid-cols-[1fr_2fr_1fr_auto] md:items-end">
        {(["title","url","description"] as const).map(field => <label key={field} className="min-w-0 font-medium">
          {field === "title" ? (en ? "Title" : "Tiêu đề") : field === "url" ? (en ? "HTTPS link" : "Liên kết HTTPS") : (en ? "Description" : "Mô tả")} {i+1}
          <input type={field === "url" ? "url" : "text"} className="gc-input mt-1" maxLength={field === "title" ? 120 : field === "url" ? 2048 : 240} required={field !== "description"} value={video[field]} onChange={e => edit({ ...draft, videos: videos.map(v => v === video ? { ...v, [field]: e.target.value } : v) })}/>
        </label>)}
        <button type="button" className="min-h-11 font-semibold text-coral" onClick={() => edit({ ...draft, videos: videos.filter(v => v !== video) })}>{remove} video {i+1}</button>
        {ProjectShowcaseSchema.shape.videos.element.safeParse(video).success && <a href={video.url} target="_blank" rel="noopener noreferrer" className="break-words font-semibold text-primary hover:underline md:col-span-full">{en ? "Open video" : "Mở video"} ↗</a>}
      </div>)}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="gc-action" disabled={!dirty || busy}>{en ? "Save draft" : "Lưu hồ sơ"}</button>
        {message ? <span role="alert" className="text-coral">{message}</span> : <span role="status" className="text-primary">
          {busy ? (en ? "Saving…" : "Đang lưu…") : dirty ? (en ? "Unsaved edits" : "Có thay đổi chưa lưu") : draft.version > 0 ? <span className="gc-reveal inline-block">{en ? "✓ Saved" : "✓ Đã lưu"}</span> : ""}
        </span>}
      </div>
    </fieldset>
  </form>;
}
