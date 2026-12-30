/**
 * لوجو «منصتك» — الشتلة المرسومة بإيد، من طقم اللوجو الرسمي.
 * نفس المكوّن بيستخدم في شاشة التحميل (animate = بيترسم خط خط في لوب)
 * وفي أي مكان تاني محتاج المارك لوحده.
 */
const MARK = [
  {
    d: "M 292 700 C 352 678 412 714 476 694 C 540 674 600 708 668 686 C 706 674 736 682 752 694",
    stroke: "#2B2622",
    width: 15,
  },
  { d: "M 512 700 C 506 650 518 604 508 556 C 502 524 510 500 514 478", stroke: "#2B2622", width: 18 },
  {
    d: "M 512 574 C 452 578 400 540 384 480 C 444 460 500 500 512 574 Z",
    stroke: "#2B2622",
    width: 15,
    fill: "#C4553B",
    fillOpacity: 0.22,
  },
  { d: "M 514 526 C 580 520 640 470 656 398 C 578 386 522 438 514 526 Z", fill: "#C4553B" },
];

export function LogoMark({
  className = "size-8",
  animate = false,
  ink = "#2B2622",
  accent = "#C4553B",
}: {
  className?: string;
  animate?: boolean;
  ink?: string;
  accent?: string;
}) {
  return (
    <svg viewBox="328 122 506 371" className={className} role="img" aria-label="منصتك">
      <g transform="translate(47.40,-254.00) scale(1.0217)" strokeLinecap="round" strokeLinejoin="round">
        {MARK.map((p, i) => (
          <path
            key={p.d}
            d={p.d}
            fill={p.fill ? accent : "none"}
            fillOpacity={p.fillOpacity}
            stroke={p.stroke ? ink : "none"}
            strokeWidth={p.width}
            pathLength={p.stroke ? 1 : undefined}
            className={animate ? `mtk-d${i + 1}` : undefined}
          />
        ))}
      </g>
    </svg>
  );
}
