/**
 * لوجو «منصتك» — الشتلة المرسومة بإيد، من طقم اللوجو الرسمي.
 * animate = بيترسم خط خط في لوب (شاشة التحميل وشاشة الافتتاح).
 * colored = القلم ملوّن: الساق أخضر، الورق طيني، واللون بيمشي مع الخط
 *           نفسه بدل ما يتلوّن بعد ما الرسم يخلص.
 */
const MARK = [
  {
    d: "M 292 700 C 352 678 412 714 476 694 C 540 674 600 708 668 686 C 706 674 736 682 752 694",
    width: 15,
  },
  { d: "M 512 700 C 506 650 518 604 508 556 C 502 524 510 500 514 478", width: 18 },
  {
    d: "M 512 574 C 452 578 400 540 384 480 C 444 460 500 500 512 574 Z",
    width: 15,
    fillOpacity: 0.22,
  },
  { d: "M 514 526 C 580 520 640 470 656 398 C 578 386 522 438 514 526 Z" },
];

const GREEN = "#3E7A4E";

export function LogoMark({
  className = "size-8",
  animate = false,
  colored = false,
  ink = "#2B2622",
  accent = "#C4553B",
}: {
  className?: string;
  animate?: boolean;
  colored?: boolean;
  ink?: string;
  accent?: string;
}) {
  return (
    <svg viewBox="328 122 506 371" className={className} role="img" aria-label="منصتك">
      <g transform="translate(47.40,-254.00) scale(1.0217)" strokeLinecap="round" strokeLinejoin="round">
        {MARK.map((p, i) => {
          const isLeaf = i >= 2;
          const stroke = isLeaf ? (colored ? accent : ink) : i === 1 && colored ? GREEN : ink;
          const hasStroke = p.width != null;
          return (
            <path
              key={p.d}
              d={p.d}
              fill={isLeaf ? accent : "none"}
              fillOpacity={p.fillOpacity}
              stroke={hasStroke ? stroke : "none"}
              strokeWidth={p.width}
              pathLength={hasStroke ? 1 : undefined}
              className={
                animate
                  ? [hasStroke ? `mtk-d${i + 1}` : "", isLeaf ? `mtk-f${i - 1}` : ""]
                      .filter(Boolean)
                      .join(" ")
                  : undefined
              }
            />
          );
        })}
      </g>
    </svg>
  );
}
