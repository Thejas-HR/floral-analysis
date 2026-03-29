"use client";

import type { IdentifiedFlower, IdentifyStats, RegionHint } from "@/lib/types";
import {
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

type Phase = "idle" | "prescan" | "scanning" | "complete" | "error";
type FailKind = "nodata" | "request";

/** Exact Figma SVG — L-bracket pointing ┌, transforms create the other 3 corners */
function CornerSvg() {
  return (
    <svg
      preserveAspectRatio="none"
      width="100%"
      height="100%"
      overflow="visible"
      viewBox="0 0 30.5172 30.0085"
      fill="none"
      style={{ display: "block" }}
      aria-hidden
    >
      <line x1="1" y1="30.0085" x2="1" y2="0.991" stroke="black" strokeWidth="2" />
      <line x1="1.5" y1="1" x2="30.5172" y2="1" stroke="black" strokeWidth="2" />
    </svg>
  );
}

/**
 * Drop .gif files into /public/gifs/ and add their paths here.
 * A random one is picked on every page load.
 */
const SPECIMEN_MEDIA = [
  "/gifs/rose.gif",
  "/gifs/cactus.gif",
  "/gifs/peony.gif",
  "/gifs/cosmos.gif",
  "/gifs/chrysanthemum.gif",
  "/gifs/lanvender.gif",
  "/gifs/specimen-a.gif",
  "/gifs/specimen-b.gif",
  "/gifs/white-rose.gif",
];

const SCAN_LINES = [
  "ANALYZING COMPOSITION",
  "DETECTING STRUCTURES",
  "ISOLATING SPECIMENS",
  "MAPPING CONTOURS",
] as const;

function formatSessionLine(): string {
  const tz = "Australia/Sydney";
  const now = new Date();
  const dd = now.toLocaleString("en-GB", { timeZone: tz, day: "2-digit" });
  const mm = now.toLocaleString("en-GB", { timeZone: tz, month: "2-digit" });
  const yy = now.toLocaleString("en-GB", { timeZone: tz, year: "2-digit" });
  return `SESSION / ${dd}.${mm}.${yy} / SYDNEY_AU`;
}

function anchorOnImage(
  region: RegionHint | undefined,
  index: number,
  w: number,
  h: number,
  left: number,
  top: number
): { x: number; y: number } {
  const row = (index % 3) * 0.1;
  let nx = 0.5;
  let ny = 0.45;
  switch (region) {
    case "left":
      nx = 0.22;
      ny = 0.32 + row;
      break;
    case "right":
      nx = 0.78;
      ny = 0.32 + row;
      break;
    case "top":
      nx = 0.38 + (index % 3) * 0.1;
      ny = 0.22;
      break;
    case "bottom":
      nx = 0.38 + (index % 3) * 0.1;
      ny = 0.78;
      break;
    default:
      nx = 0.42 + (index % 2) * 0.14;
      ny = 0.36 + row * 0.6;
  }
  return { x: left + nx * w, y: top + ny * h };
}

function manhattanPath(
  ax: number,
  ay: number,
  tx: number,
  ty: number
): [number, number][] {
  const midX = tx;
  const midY = ay;
  if (Math.abs(ax - tx) >= Math.abs(ay - ty)) {
    return [
      [ax, ay],
      [midX, midY],
      [tx, ty],
    ];
  }
  return [
    [ax, ay],
    [ax, ty],
    [tx, ty],
  ];
}

type LineSegment = { d: string; ax: number; ay: number; tx: number; ty: number };

function computeLineSegments(
  grid: DOMRect,
  img: DOMRect,
  flowers: IdentifiedFlower[],
  calloutEls: (HTMLDivElement | null)[]
): LineSegment[] {
  const next: LineSegment[] = [];
  flowers.forEach((f, i) => {
    const el = calloutEls[i];
    if (!el) return;
    const cr = el.getBoundingClientRect();
    const { x: ax, y: ay } = anchorOnImage(
      f.regionHint,
      i,
      img.width,
      img.height,
      img.left,
      img.top
    );
    const onLeft = cr.right <= img.left + 4;
    const onRight = cr.left >= img.right - 4;
    const tx = onLeft ? cr.right : onRight ? cr.left : cr.left + cr.width / 2;
    const ty = cr.top + cr.height / 2;
    const path = manhattanPath(ax, ay, tx, ty);
    const d = path
      .map(([x, y], j) => `${j === 0 ? "M" : "L"} ${x - grid.left} ${y - grid.top}`)
      .join(" ");
    next.push({
      d,
      ax: ax - grid.left,
      ay: ay - grid.top,
      tx: tx - grid.left,
      ty: ty - grid.top,
    });
  });
  return next;
}

const CalloutCard = forwardRef<
  HTMLDivElement,
  {
    flower: IdentifiedFlower;
    index: number;
    phase: Phase;
    active: boolean;
    onEnter: () => void;
    onLeave: () => void;
  }
>(function CalloutCard(
  { flower, index, phase, active, onEnter, onLeave },
  ref
) {
  const show = phase === "complete";
  const conf = Number.isFinite(flower.confidence)
    ? `${flower.confidence.toFixed(1)}%`
    : "—";

  return (
    <div
      ref={ref}
      className={`hud-callout border border-[var(--ink)] bg-[var(--paper)] text-left transition-opacity duration-100 ${show ? "callout-reveal pointer-events-auto cursor-default" : "pointer-events-none opacity-0"} ${active ? "shadow-[inset_0_0_0_1px_var(--ink)]" : ""}`}
      style={{
        animationDelay: show ? `${index * 90}ms` : "0ms",
      }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      <div className="bg-[var(--ink)] px-2 py-1 font-mono text-[13px] font-medium uppercase tracking-wide text-[var(--paper)]">
        {(flower.commonName || flower.tag).toUpperCase()}
      </div>
      <div className="space-y-1 px-2 py-2 font-mono text-[13px] leading-snug tracking-tight">
        <div>SPECIES: {flower.species}</div>
        <div>CONFIDENCE: {conf}</div>
      </div>
    </div>
  );
});

function formatLocalTime(): string {
  const tz = "Australia/Sydney";
  const now = new Date();
  return now.toLocaleString("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function FloralInterface() {
  const [session, setSession] = useState(formatSessionLine);
  const [localTime, setLocalTime] = useState(formatLocalTime);
  const [totalScans, setTotalScans] = useState<number | null>(null);
  const [specimenSrc] = useState(() => {
    const i = Math.floor(Math.random() * SPECIMEN_MEDIA.length);
    return SPECIMEN_MEDIA[i] ?? SPECIMEN_MEDIA[0]!;
  });
  const [phase, setPhase] = useState<Phase>("idle");
  const [failKind, setFailKind] = useState<FailKind>("nodata");
  const [errorDetail, setErrorDetail] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [flowers, setFlowers] = useState<IdentifiedFlower[]>([]);
  const [stats, setStats] = useState<IdentifyStats | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [scanLineIdx, setScanLineIdx] = useState(0);
  const [lineSegments, setLineSegments] = useState<LineSegment[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const calloutRefs = useRef<(HTMLDivElement | null)[]>([]);

  const relayout = useCallback(() => {
    if (!gridRef.current || !imageRef.current) return;
    const g = gridRef.current.getBoundingClientRect();
    const img = imageRef.current.getBoundingClientRect();
    if (img.width < 4 || flowers.length === 0) {
      setLineSegments([]);
      return;
    }
    setLineSegments(
      computeLineSegments(g, img, flowers, calloutRefs.current)
    );
  }, [flowers]);

  useEffect(() => {
    const t = setInterval(() => setSession(formatSessionLine()), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setLocalTime(formatLocalTime()), 1_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    fetch("/api/stats")
      .then((r) => r.json())
      .then((d) => {
        if (typeof d?.totalScans === "number") setTotalScans(d.totalScans);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (phase !== "scanning") return;
    const t = setInterval(
      () => setScanLineIdx((i) => (i + 1) % SCAN_LINES.length),
      2000
    );
    return () => clearInterval(t);
  }, [phase]);

  useEffect(() => {
    calloutRefs.current = [];
  }, [flowers]);

  const runIdentify = useCallback(async () => {
    if (!file) return;
    setPhase("scanning");
    setFlowers([]);
    setStats(null);
    setHovered(null);
    setLineSegments([]);
    setErrorDetail("");

    try {
      const fd = new FormData();
      fd.set("image", file);
      const res = await fetch("/api/identify", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setFailKind("request");
        if (typeof data?.error === "string") setErrorDetail(data.error);
        setPhase("error");
        return;
      }
      if (data?.containsFlowers === false) {
        setFailKind("nodata");
        setErrorDetail(
          typeof data?.rejectMessage === "string"
            ? data.rejectMessage
            : "Please upload a flower or bouquet image for analysis"
        );
        setPhase("error");
        return;
      }
      const fl = data.flowers as IdentifiedFlower[];
      if (!Array.isArray(fl) || fl.length === 0) {
        setFailKind("nodata");
        setErrorDetail("Please upload a flower or bouquet image for analysis");
        setPhase("error");
        return;
      }
      setFlowers(fl);
      setStats(data.stats as IdentifyStats);
      setPhase("complete");
      // Refresh scan counter after successful identify
      fetch("/api/stats")
        .then((r) => r.json())
        .then((d) => {
          if (typeof d?.totalScans === "number") setTotalScans(d.totalScans);
        })
        .catch(() => {});
    } catch (e) {
      setFailKind("request");
      setErrorDetail(e instanceof Error ? e.message : "Unknown failure");
      setPhase("error");
    }
  }, [file]);

  useEffect(() => {
    if (phase !== "prescan" || !file) return;
    const t = setTimeout(() => {
      void runIdentify();
    }, 450);
    return () => clearTimeout(t);
  }, [phase, file, runIdentify]);

  useLayoutEffect(() => {
    if (phase !== "complete" || flowers.length === 0) {
      setLineSegments([]);
      return;
    }
    requestAnimationFrame(() => relayout());
  }, [phase, flowers, previewUrl, relayout]);

  useEffect(() => {
    if (phase !== "complete" || flowers.length === 0) return;
    const ro = new ResizeObserver(() => relayout());
    if (gridRef.current) ro.observe(gridRef.current);
    return () => ro.disconnect();
  }, [phase, flowers, relayout]);

  const pickFile = (f: File | null) => {
    if (!f || !f.type.startsWith("image/")) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
    setPhase("prescan");
  };

  const resetIdle = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setFlowers([]);
    setStats(null);
    setPhase("idle");
    setHovered(null);
    setLineSegments([]);
    setErrorDetail("");
  };

  const exportData = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            session,
            stats,
            flowers,
          },
          null,
          2
        ),
      ],
      { type: "application/json" }
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "export-specimens.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const showTopRight =
    phase === "prescan" ||
    phase === "scanning" ||
    phase === "complete" ||
    phase === "error";
  const showBottom =
    phase === "prescan" ||
    phase === "complete" ||
    phase === "error";

  const dim = hovered !== null && phase === "complete";

  const showGrid =
    phase === "prescan" ||
    phase === "complete" ||
    phase === "error";

  return (
    <div className="hud-grid flex min-h-screen flex-col text-[var(--ink)]">
      <header className="flex shrink-0 items-start justify-between px-[40px] py-[20px]">
        <div className="flex flex-col gap-[4px] leading-tight tracking-tight">
          <div className="text-[16px] font-medium uppercase text-[var(--ink)]">
            FLORAL RECOGNITION INTERFACE
          </div>
          <div className="text-[16px] font-medium uppercase text-[rgba(0,0,0,0.5)]">
            {session}
          </div>
        </div>
        <div
          className="text-right font-mono text-[13px] tracking-tight transition-opacity duration-150"
          style={{ opacity: dim ? 0.6 : 1 }}
        >
          {phase === "idle" ? (
            <div className="flex flex-col gap-[4px] text-right text-[16px] font-medium uppercase">
              <div>
                <span className="text-[var(--ink)]">TOTAL SCANS</span>
                <span className="text-[rgba(0,0,0,0.5)]">
                  {": "}
                  {totalScans === null
                    ? "—"
                    : String(totalScans).padStart(3, "0")}
                </span>
              </div>
              <div className="text-[rgba(0,0,0,0.5)]">VIEW PREVIOUS ANALYSIS</div>
            </div>
          ) : !showTopRight ? (
            <span className="text-transparent">.</span>
          ) : phase === "prescan" ? (
            <>STATUS: READY</>
          ) : phase === "scanning" ? (
            <>STATUS: SCANNING</>
          ) : phase === "complete" && stats ? (
            <div className="space-y-0.5">
              <div>OBJECTS: {String(stats.objects).padStart(2, "0")}</div>
              <div>SPECIES: {String(stats.species).padStart(2, "0")}</div>
              <div>STATUS: LOCKED</div>
            </div>
          ) : phase === "error" ? (
            <>STATUS: OPEN</>
          ) : null}
        </div>
      </header>

      <main className="relative flex flex-1 flex-col px-4 pb-16 pt-2 md:px-6">
        {phase !== "idle" && (
          <div className="pointer-events-none mb-4 mt-1 flex flex-col items-center gap-1 text-center">
            <h1 className="hud-title text-[clamp(24px,3.5vw,42px)] font-medium leading-none">
              Floral Analysis Interface
            </h1>
            <p className="hud-subtext font-mono text-[14px]">
              Upload your bouquet and identify the flowers
            </p>
          </div>
        )}
        {phase === "idle" && (
          <div className="flex flex-1 flex-col items-center justify-center">
            {/*
              Bracket zone: 340×408px
              Corner SVGs: exact Figma asset (strokeWidth=2, viewBox 30.5×30)
              Transforms match Figma: TL=as-is, BL=-scaleY, TR=-scaleY+rotate180, BR=rotate180
            */}
            <div className="relative" style={{ width: 340, height: 408 }}>

              {/* ── TL corner (┌) ── */}
              <div className="pointer-events-none absolute left-0 top-0" style={{ width: 29, height: 29 }}>
                <div className="absolute" style={{ inset: '-3.42% 0 0 -5.17%' }}>
                  <CornerSvg />
                </div>
              </div>

              {/* ── BL corner (└) — flip vertically ── */}
              <div className="pointer-events-none absolute bottom-0 left-0" style={{ width: 29, height: 29 }}>
                <div className="-scale-y-100">
                  <div className="relative" style={{ width: 29, height: 29 }}>
                    <div className="absolute" style={{ inset: '-3.42% 0 0 -5.17%' }}>
                      <CornerSvg />
                    </div>
                  </div>
                </div>
              </div>

              {/* ── TR corner (┐) — flip vertically + rotate 180° ── */}
              <div className="pointer-events-none absolute right-0 top-0" style={{ width: 29, height: 29 }}>
                <div className="-scale-y-100 rotate-180">
                  <div className="relative" style={{ width: 29, height: 29 }}>
                    <div className="absolute" style={{ inset: '-3.42% 0 0 -5.17%' }}>
                      <CornerSvg />
                    </div>
                  </div>
                </div>
              </div>

              {/* ── BR corner (┘) — rotate 180° ── */}
              <div className="pointer-events-none absolute bottom-0 right-0" style={{ width: 29, height: 29 }}>
                <div className="rotate-180">
                  <div className="relative" style={{ width: 29, height: 29 }}>
                    <div className="absolute" style={{ inset: '-3.42% 0 0 -5.17%' }}>
                      <CornerSvg />
                    </div>
                  </div>
                </div>
              </div>

              {/* ── Horizontal lines (top and bottom, inset from corners) ── */}
              <div aria-hidden className="pointer-events-none absolute" style={{ left: 43, top: 10, width: 254, height: 0, borderTop: '1px dashed rgba(217,217,217,0.9)' }} />
              <div aria-hidden className="pointer-events-none absolute" style={{ left: 43, bottom: 13, width: 254, height: 0, borderTop: '1px dashed rgba(217,217,217,0.9)' }} />

              {/* ── Vertical lines (left and right, inset from corners) ── */}
              <div aria-hidden className="pointer-events-none absolute" style={{ left: 14, top: 37, bottom: 41, width: 0, borderLeft: '1px dashed rgba(217,217,217,0.9)' }} />
              <div aria-hidden className="pointer-events-none absolute" style={{ right: 14, top: 37, bottom: 41, width: 0, borderLeft: '1px dashed rgba(217,217,217,0.9)' }} />

              {/* ── Specimen GIF (small dashed box, centered in zone) ── */}
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); pickFile(e.dataTransfer.files[0] ?? null); }}
                aria-label="Upload specimen"
                className="absolute overflow-hidden border border-dashed border-[rgba(144,144,144,0.2)] transition-opacity hover:opacity-80"
                style={{ left: '50%', transform: 'translateX(-50%)', top: 91, width: 130, height: 160 }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={specimenSrc}
                  alt=""
                  aria-hidden
                  className="h-full w-full object-cover"
                  style={{ imageRendering: "pixelated" }}
                />
              </button>

              {/* ── INSERT SAMPLE [+] ── */}
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); pickFile(e.dataTransfer.files[0] ?? null); }}
                className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[20px] font-medium uppercase tracking-wide text-[var(--ink)] transition-opacity hover:opacity-70"
                style={{ top: 285 }}
              >
                INSERT SAMPLE{" "}
                <span style={{ fontWeight: 200 }}>[+]</span>
              </button>

              {/* ── DROP IMAGE OR CLICK TO UPLOAD ── */}
              <p
                aria-hidden
                className="pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[12px] uppercase tracking-wide text-[rgba(0,0,0,0.5)]"
                style={{ top: 326 }}
              >
                DROP IMAGE OR CLICK TO UPLOAD
              </p>
            </div>

            {/* AWAITING INPUT — below bracket zone */}
            <div className="mt-[10px] text-[16px] uppercase text-[rgba(0,0,0,0.5)]">
              AWAITING INPUT
            </div>

            {/* Single decorative + bottom-left of page (Figma node 226) */}
            <span
              aria-hidden
              className="pointer-events-none fixed bottom-10 hidden select-none text-[36px] leading-none text-[#d9d9d9] md:block"
              style={{ fontWeight: 200, left: 'calc(16.67% + 26px)' }}
            >
              +
            </span>
          </div>
        )}

        {/* ── Scanning phase ─────────────────────────────────────────────── */}
        {phase === "scanning" && (
          <div className="flex flex-1 flex-col items-center justify-center">

            {/* "SCANNING..." with animated dots — above frame */}
            <div className="mb-6 text-[16px] uppercase text-[rgba(0,0,0,0.5)]">
              SCANNING<span className="scanning-dots" aria-hidden />
            </div>

            {/* Bracket zone — same dimensions as idle */}
            <div className="relative" style={{ width: 340, height: 408 }}>

              {/* TL corner (┌) */}
              <div className="pointer-events-none absolute left-0 top-0" style={{ width: 29, height: 29 }}>
                <div className="absolute" style={{ inset: '-3.42% 0 0 -5.17%' }}><CornerSvg /></div>
              </div>
              {/* BL corner (└) */}
              <div className="pointer-events-none absolute bottom-0 left-0" style={{ width: 29, height: 29 }}>
                <div className="-scale-y-100">
                  <div className="relative" style={{ width: 29, height: 29 }}>
                    <div className="absolute" style={{ inset: '-3.42% 0 0 -5.17%' }}><CornerSvg /></div>
                  </div>
                </div>
              </div>
              {/* TR corner (┐) */}
              <div className="pointer-events-none absolute right-0 top-0" style={{ width: 29, height: 29 }}>
                <div className="-scale-y-100 rotate-180">
                  <div className="relative" style={{ width: 29, height: 29 }}>
                    <div className="absolute" style={{ inset: '-3.42% 0 0 -5.17%' }}><CornerSvg /></div>
                  </div>
                </div>
              </div>
              {/* BR corner (┘) */}
              <div className="pointer-events-none absolute bottom-0 right-0" style={{ width: 29, height: 29 }}>
                <div className="rotate-180">
                  <div className="relative" style={{ width: 29, height: 29 }}>
                    <div className="absolute" style={{ inset: '-3.42% 0 0 -5.17%' }}><CornerSvg /></div>
                  </div>
                </div>
              </div>

              {/* Dashed frame lines */}
              <div aria-hidden className="pointer-events-none absolute" style={{ left: 43, top: 10, width: 254, height: 0, borderTop: '1px dashed rgba(217,217,217,0.9)' }} />
              <div aria-hidden className="pointer-events-none absolute" style={{ left: 43, bottom: 13, width: 254, height: 0, borderTop: '1px dashed rgba(217,217,217,0.9)' }} />
              <div aria-hidden className="pointer-events-none absolute" style={{ left: 14, top: 37, bottom: 41, width: 0, borderLeft: '1px dashed rgba(217,217,217,0.9)' }} />
              <div aria-hidden className="pointer-events-none absolute" style={{ right: 14, top: 37, bottom: 41, width: 0, borderLeft: '1px dashed rgba(217,217,217,0.9)' }} />

              {/* Uploaded image + sweep line — fills inner area of zone */}
              {previewUrl && (
                <div
                  className="absolute overflow-hidden"
                  style={{ left: 29, top: 29, right: 29, bottom: 29 }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt=""
                    className="h-full w-full object-cover"
                    draggable={false}
                  />
                  {/* Horizontal scan line sweeping top → bottom */}
                  <div className="scan-line-sweep" aria-hidden />
                </div>
              )}
            </div>

            {/* Rotating micro-text — below frame */}
            <div
              key={scanLineIdx}
              className="scan-text-fade mt-6 text-[16px] uppercase text-[rgba(0,0,0,0.5)]"
            >
              {SCAN_LINES[scanLineIdx]}
            </div>
          </div>
        )}

        {showGrid && (
          <div
            ref={gridRef}
            className="relative mx-auto w-full max-w-5xl flex-1"
            style={{ opacity: dim ? 0.6 : 1 }}
          >
            {phase === "complete" && lineSegments.length > 0 && (
              <svg
                className="pointer-events-none absolute inset-0 z-[25] h-full w-full overflow-visible"
                aria-hidden
              >
                {lineSegments.map((seg, i) => (
                  <g key={i}>
                    <path
                      d={seg.d}
                      fill="none"
                      stroke="var(--line)"
                      strokeWidth={hovered === i ? 1.5 : 1}
                      vectorEffect="non-scaling-stroke"
                      className="transition-[stroke-width] duration-100"
                    />
                    <rect
                      x={seg.ax - 2}
                      y={seg.ay - 2}
                      width={4}
                      height={4}
                      fill="var(--ink)"
                      className="transition-opacity duration-100"
                      opacity={hovered !== null && hovered !== i ? 0.45 : 1}
                    />
                    <rect
                      x={seg.tx - 2}
                      y={seg.ty - 2}
                      width={4}
                      height={4}
                      fill="var(--ink)"
                      className="transition-opacity duration-100"
                      opacity={hovered !== null && hovered !== i ? 0.45 : 1}
                    />
                  </g>
                ))}
              </svg>
            )}

            <div
              className="relative z-10 mx-auto grid w-full max-w-4xl grid-cols-1 gap-6 md:grid-cols-12 md:gap-4"
            >
              <div className="relative z-10 flex flex-col gap-4 md:col-span-3 md:pr-2">
                {flowers.map(
                  (f, i) =>
                    i % 2 === 0 && (
                      <CalloutCard
                        key={`L-${i}-${f.tag}`}
                        ref={(el) => {
                          calloutRefs.current[i] = el;
                        }}
                        flower={f}
                        index={i}
                        phase={phase}
                        active={hovered === i}
                        onEnter={() => setHovered(i)}
                        onLeave={() => setHovered(null)}
                      />
                    )
                )}
              </div>

              <div className="relative z-10 flex flex-col items-center md:col-span-6">
                {/* Reference: small framed label + upload glyph above specimen */}
                {(phase === "prescan" ||
                  phase === "complete" ||
                  phase === "error") && (
                  <div className="mb-3 flex flex-col items-center gap-1">
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      className="border border-[var(--ink)] bg-[var(--ink)] px-4 py-2 font-mono text-[13px] font-semibold uppercase tracking-[0.18em] text-[var(--paper)] hover:opacity-90"
                    >
                      UPLOAD NEW SAMPLE
                    </button>
                    <svg
                      width="10"
                      height="10"
                      viewBox="0 0 10 10"
                      className="text-[var(--ink)] opacity-70"
                      aria-hidden
                    >
                      <path
                        d="M5 1.5 V7 M2.5 4 L5 1.5 L7.5 4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1"
                      />
                    </svg>
                  </div>
                )}
                <div className="relative inline-block max-h-[min(56vh,520px)] max-w-full">
                  <div className="relative inline-block max-h-[min(56vh,520px)] max-w-full">
                    {(phase === "prescan" ||
                      phase === "complete" ||
                      phase === "error") && (
                      <>
                        <span
                          className="pointer-events-none absolute -left-1 -top-1 z-20 h-3 w-3 border-l border-t border-[var(--ink)]"
                          aria-hidden
                        />
                        <span
                          className="pointer-events-none absolute -right-1 -top-1 z-20 h-3 w-3 border-r border-t border-[var(--ink)]"
                          aria-hidden
                        />
                        <span
                          className="pointer-events-none absolute -bottom-1 -left-1 z-20 h-3 w-3 border-b border-l border-[var(--ink)]"
                          aria-hidden
                        />
                        <span
                          className="pointer-events-none absolute -bottom-1 -right-1 z-20 h-3 w-3 border-b border-r border-[var(--ink)]"
                          aria-hidden
                        />
                      </>
                    )}

                    {previewUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        ref={imageRef}
                        src={previewUrl}
                        alt=""
                        onLoad={() => relayout()}
                        className={`relative z-10 block max-h-[min(56vh,520px)] w-auto max-w-full object-contain ${phase === "complete" && hovered !== null ? "brightness-[0.92]" : ""} ${phase === "error" ? "opacity-40" : ""}`}
                        draggable={false}
                      />
                    )}


                    {phase === "error" && (
                      <div className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-[var(--paper)]/85 text-center">
                        <div className="text-sm font-medium uppercase tracking-[0.15em]">
                          {failKind === "nodata"
                            ? "PLEASE UPLOAD A FLOWER OR BOUQUET IMAGE"
                            : "REQUEST FAILED"}
                        </div>
                        <div className="font-mono text-[13px] tracking-tight text-[var(--ink)]/75">
                          {failKind === "nodata"
                            ? "TRY AGAIN WITH A FLOWER PHOTO"
                            : "RETRY INPUT"}
                        </div>
                        {errorDetail ? (
                          <div className="max-w-[420px] border border-[var(--ink)]/25 px-2 py-1 font-mono text-[9px] tracking-tight text-[var(--ink)]/70">
                            {errorDetail}
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="relative z-10 flex flex-col gap-4 md:col-span-3 md:pl-2">
                {flowers.map(
                  (f, i) =>
                    i % 2 === 1 && (
                      <CalloutCard
                        key={`R-${i}-${f.tag}`}
                        ref={(el) => {
                          calloutRefs.current[i] = el;
                        }}
                        flower={f}
                        index={i}
                        phase={phase}
                        active={hovered === i}
                        onEnter={() => setHovered(i)}
                        onLeave={() => setHovered(null)}
                      />
                    )
                )}
              </div>
            </div>
          </div>
        )}

        {hovered !== null && phase === "complete" && flowers[hovered] && (
          <div className="pointer-events-none fixed bottom-24 left-4 z-50 max-w-xs border border-[var(--ink)] bg-[var(--paper)] p-3 font-mono text-[13px] leading-relaxed tracking-tight md:left-8">
            <div className="mb-1 font-medium uppercase">SPECIMEN IDENTIFIED</div>
            <div>SPECIES: {flowers[hovered].species}</div>
            <div>COMMON: {flowers[hovered].commonName}</div>
            <div>
              CONFIDENCE:{" "}
              {Number.isFinite(flowers[hovered].confidence)
                ? `${flowers[hovered].confidence.toFixed(1)}%`
                : "—"}
            </div>
          </div>
        )}

        {showBottom && (
          <div
            className="mt-6 flex flex-col items-center gap-2 font-mono text-[13px] tracking-tight"
            style={{ opacity: dim ? 0.6 : 1 }}
          >
            {phase === "prescan" && <span>AWAITING SCAN</span>}
            {phase === "complete" && (
              <span className="tracking-[0.2em]">SCAN COMPLETE</span>
            )}
          </div>
        )}
      </main>

      {/* Reference: corner tick / stream decorations */}
      {showGrid && (
        <>
          <div
            className="pointer-events-none fixed bottom-11 left-4 z-[1] hidden items-center md:flex"
            aria-hidden
          >
            <div className="hud-bottom-ticks">
              <div className="hud-bottom-ticks__line w-12" />
              <div className="hud-bottom-ticks__dots">
                <span />
                <span />
                <span />
                <span />
              </div>
              <div className="hud-bottom-ticks__line w-6" />
            </div>
          </div>
          <div
            className="pointer-events-none fixed bottom-11 right-4 z-[1] hidden items-center md:flex"
            aria-hidden
          >
            <div className="hud-bottom-ticks">
              <div className="hud-bottom-ticks__line w-6" />
              <div className="hud-bottom-ticks__dots">
                <span />
                <span />
                <span />
                <span />
              </div>
              <div className="hud-bottom-ticks__line w-12" />
            </div>
          </div>
        </>
      )}

      <footer className="fixed bottom-0 left-0 right-0 flex items-center border-t border-dashed border-[var(--ink)] bg-[var(--paper)] px-[40px] py-[20px] text-[16px] font-medium uppercase">
        {phase === "idle" ? (
          <>
            <span className="flex-1 text-left text-[var(--ink)]">LOCAL TIME / {localTime}</span>
            <span className="flex-1 text-center text-[11px] text-[rgba(0,0,0,0.4)]">
              CRAFTED BY{" "}
              <a
                href="https://tjwhite.space"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[rgba(0,0,0,0.5)] underline [text-decoration-skip-ink:none] transition-opacity hover:opacity-70"
              >
                TJWHITE.SPACE
              </a>
            </span>
            <span className="flex-1 text-right text-[rgba(0,0,0,0.5)]">SYSTEM STABLE</span>
          </>
        ) : (
          <>
            <button
              type="button"
              className="border border-transparent px-1 text-[var(--ink)]/70 hover:border-[var(--ink)] hover:text-[var(--ink)]"
              onClick={() => void runIdentify()}
            >
              RE-SCAN
            </button>
            <button
              type="button"
              className="border border-transparent px-1 text-[var(--ink)]/70 hover:border-[var(--ink)] hover:text-[var(--ink)]"
              onClick={resetIdle}
            >
              UPLOAD NEW
            </button>
            {phase === "complete" && flowers.length > 0 && (
              <button
                type="button"
                className="border border-transparent px-1 text-[var(--ink)]/70 hover:border-[var(--ink)] hover:text-[var(--ink)]"
                onClick={exportData}
              >
                EXPORT DATA
              </button>
            )}
          </>
        )}
      </footer>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
      />

    </div>
  );
}
