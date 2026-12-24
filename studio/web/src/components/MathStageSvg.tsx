import type { ReactNode } from "react";
import type {
  AspectRatio,
  Beat,
  RenderMode,
  StyleKit,
  VisualEffects,
} from "../types/studio";
import { normalizeStyleEffects } from "../utils/styleDesigner";

interface MathStageSvgProps {
  id: string;
  sceneKind: Beat["sceneKind"];
  aspect: AspectRatio;
  mode: RenderMode;
  styleKit: StyleKit;
  highlightKey?: string;
  visualEffects: VisualEffects;
}

export function MathStageSvg({
  id,
  sceneKind,
  aspect,
  mode,
  styleKit,
  highlightKey = "",
  visualEffects,
}: MathStageSvgProps) {
  const vert = aspect === "9:16";
  const wire = mode === "wireframe";
  const W = vert ? 270 : 640;
  const H = vert ? 480 : 360;

  const bg = wire ? "#0f172a" : styleKit.transparent ? "none" : styleKit.bg;
  const gm = wire ? "#1e293b" : styleKit.gridMinor;
  const gM = wire ? "#283548" : styleKit.gridMajor;
  const ink = wire ? "#93c5fd" : styleKit.ink;
  const acc = wire ? "#93c5fd" : styleKit.accent;
  const sec = wire ? "#60a5fa" : styleKit.secondary;
  const ter = wire ? "#38bdf8" : styleKit.tertiary;
  const hlCol = wire ? "#fbbf24" : styleKit.highlight;
  const dash = wire ? "6 4" : undefined;
  const swScale = styleKit.strokeWidth / 3.8;

  const cx = vert ? 135 : 176;
  const cy = vert ? 142 : 186;
  const r = vert ? 84 : 112;
  const pt = (d: number) => ({
    x: cx + r * Math.cos((d * Math.PI) / 180),
    y: cy - r * Math.sin((d * Math.PI) / 180),
  });
  const norm = (x: number, y: number) => {
    const m = Math.hypot(x, y) || 1;
    return { x: x / m, y: y / m };
  };

  const halo = (x: number, y: number, rx: number) => (
    <circle
      cx={x}
      cy={y}
      r={rx}
      fill="none"
      stroke="#fbbf24"
      strokeWidth={5}
      strokeOpacity={0.88}
      strokeDasharray="6 4"
    />
  );

  // Live SVG FX (disabled in wireframe mode so technical overlay stays crisp)
  const fx = normalizeStyleEffects(styleKit.effects);
  const hasSketch = !wire && fx.sketchiness > 0.01;
  const hasChroma = !wire && fx.chromaticAberration > 0.1;
  const hasGlow = !wire && fx.glow > 0.01;
  const hasFilterFx = hasSketch || hasChroma || hasGlow;
  const hasScanlines = !wire && fx.scanlines > 0.01;
  const hasGrain = !wire && fx.grain > 0.01;
  const hasVignette = !wire && fx.vignette > 0.01;

  const chromaShift = fx.chromaticAberration * (vert ? 0.65 : 0.9);
  const afterSketch = hasSketch ? "sketch_out" : "SourceGraphic";
  const afterChroma = hasChroma ? "ca_out" : afterSketch;

  const renderStageSvg = (content: ReactNode) => (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full block" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <pattern id={`${id}1`} width="16" height="16" patternUnits="userSpaceOnUse">
          <path d="M16 0L0 0 0 16" fill="none" stroke={gm} strokeWidth="0.8" />
        </pattern>
        <pattern id={`${id}2`} width="64" height="64" patternUnits="userSpaceOnUse">
          <rect width="64" height="64" fill={`url(#${id}1)`} />
          <path d="M64 0L0 0 0 64" fill="none" stroke={gM} strokeWidth="1.2" />
        </pattern>

        {hasFilterFx && (
          <filter
            id={`${id}_fx`}
            filterUnits="userSpaceOnUse"
            x={-Math.round(W * 0.1)}
            y={-Math.round(H * 0.1)}
            width={Math.round(W * 1.2)}
            height={Math.round(H * 1.2)}
          >
            {hasSketch && (
              <>
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.035"
                  numOctaves="2"
                  seed="7"
                  result="sketch_noise"
                />
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="sketch_noise"
                  scale={fx.sketchiness * 6.5}
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="sketch_out"
                />
              </>
            )}

            {hasChroma && (
              <>
                <feColorMatrix
                  in={afterSketch}
                  type="matrix"
                  values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                  result="ca_r"
                />
                <feOffset in="ca_r" dx={-chromaShift} dy="0" result="ca_r_off" />
                <feColorMatrix
                  in={afterSketch}
                  type="matrix"
                  values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                  result="ca_g"
                />
                <feColorMatrix
                  in={afterSketch}
                  type="matrix"
                  values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                  result="ca_b"
                />
                <feOffset in="ca_b" dx={chromaShift} dy="0" result="ca_b_off" />
                <feComposite
                  in="ca_r_off"
                  in2="ca_g"
                  operator="arithmetic"
                  k1="0"
                  k2="1"
                  k3="1"
                  k4="0"
                  result="ca_rg"
                />
                <feComposite
                  in="ca_rg"
                  in2="ca_b_off"
                  operator="arithmetic"
                  k1="0"
                  k2="1"
                  k3="1"
                  k4="0"
                  result="ca_out"
                />
              </>
            )}

            {hasGlow && (
              <>
                <feGaussianBlur
                  in={afterChroma}
                  stdDeviation={fx.glow * 5.5}
                  result="glow_blur"
                />
                <feMerge>
                  <feMergeNode in="glow_blur" />
                  <feMergeNode in={afterChroma} />
                </feMerge>
              </>
            )}
          </filter>
        )}

        {hasScanlines && (
          <pattern id={`${id}_scan`} width="4" height="3" patternUnits="userSpaceOnUse">
            <rect x="0" y="1.5" width="4" height="1.5" fill="#000000" />
          </pattern>
        )}

        {hasGrain && (
          <filter
            id={`${id}_grain`}
            filterUnits="userSpaceOnUse"
            x="0"
            y="0"
            width={W}
            height={H}
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.75"
              numOctaves="2"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
          </filter>
        )}

        {hasVignette && (
          <radialGradient id={`${id}_vig`} cx="50%" cy="50%" r="65%">
            <stop offset="52%" stopColor="#000000" stopOpacity="0" />
            <stop offset="100%" stopColor="#000000" stopOpacity="1" />
          </radialGradient>
        )}
      </defs>

      {bg !== "none" && <rect width={W} height={H} fill={bg} />}
      {styleKit.showGrid && <rect width={W} height={H} fill={`url(#${id}2)`} />}

      <g filter={hasFilterFx ? `url(#${id}_fx)` : undefined}>{content}</g>

      {hasScanlines && (
        <rect
          width={W}
          height={H}
          fill={`url(#${id}_scan)`}
          opacity={fx.scanlines * 0.34}
          pointerEvents="none"
        />
      )}
      {hasGrain && (
        <rect
          width={W}
          height={H}
          filter={`url(#${id}_grain)`}
          opacity={fx.grain * 0.22}
          style={{ mixBlendMode: "overlay" }}
          pointerEvents="none"
        />
      )}
      {hasVignette && (
        <rect
          width={W}
          height={H}
          fill={`url(#${id}_vig)`}
          opacity={fx.vignette * 0.72}
          pointerEvents="none"
        />
      )}
    </svg>
  );

  // Alternate Segment Theorem scenes
  if (sceneKind === "alt_b1" || sceneKind === "alt_b2") {
    const P = pt(-90);
    const Q = pt(35);
    const R = pt(155);
    const showAlt = sceneKind === "alt_b2";
    return renderStageSvg(
      <>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={ink} strokeWidth={3.6 * swScale} strokeDasharray={dash} />
        <line x1={cx - r * 1.15} y1={P.y} x2={cx + r * 1.15} y2={P.y} stroke={ter} strokeWidth={3.4 * swScale} />
        <polygon points={`${P.x},${P.y} ${Q.x},${Q.y} ${R.x},${R.y}`} fill="none" stroke={ink} strokeWidth={3.2 * swScale} />
        <circle cx={P.x} cy={P.y} r="4.5" fill={hlCol} />
        <text x={P.x - 4} y={P.y + 18} fill={ink} fontFamily="Georgia,serif" fontStyle="italic" fontSize="14" fontWeight="700">P</text>
        <text x={Q.x + 8} y={Q.y + 2} fill={ink} fontFamily="Georgia,serif" fontStyle="italic" fontSize="14" fontWeight="700">Q</text>
        <text x={R.x - 16} y={R.y} fill={ink} fontFamily="Georgia,serif" fontStyle="italic" fontSize="14" fontWeight="700">R</text>
        <text x={vert ? 135 : 460} y={vert ? 310 : 120} textAnchor="middle" fill={ter} fontFamily="system-ui,sans-serif" fontSize="11" fontWeight="700" letterSpacing="1.3">
          ALTERNATE SEGMENT
        </text>
        <text x={vert ? 135 : 460} y={vert ? 344 : 170} textAnchor="middle" fill={showAlt ? sec : acc} fontFamily="Georgia,serif" fontStyle="italic" fontSize={vert ? 16 : 22} fontWeight="700">
          {showAlt ? "∠TPQ = ∠PRQ" : "Tangent at P"}
        </text>
        {highlightKey === "tangent" && halo(P.x + 28, P.y - 10, 26)}
        {highlightKey === "eq" && halo(R.x + 22, R.y + 8, 26)}
      </>,
    );
  }

  // Blank canvas scene
  if (sceneKind === "blank") {
    return renderStageSvg(
      <>
        {wire && (
          <rect
            x={W / 2 - (vert ? 90 : 120)}
            y={H / 2 - 42}
            width={vert ? 180 : 240}
            height={84}
            rx={10}
            fill="none"
            stroke={ink}
            strokeOpacity={0.35}
            strokeWidth={1.5}
            strokeDasharray="6 4"
          />
        )}
        <text
          x={W / 2}
          y={H / 2 - 6}
          textAnchor="middle"
          fill={ink}
          fillOpacity={0.5}
          fontFamily="system-ui,sans-serif"
          fontSize={vert ? 15 : 18}
          fontWeight="600"
          letterSpacing="0.4"
        >
          Blank Canvas
        </text>
        <text
          x={W / 2}
          y={H / 2 + 18}
          textAnchor="middle"
          fill={ink}
          fillOpacity={0.35}
          fontFamily="system-ui,sans-serif"
          fontSize={vert ? 11 : 12.5}
        >
          Add cues to draw
        </text>
      </>,
    );
  }

  // Question 16 scenes
  const A = pt(160);
  const B = pt(-20);
  const C = pt(-92);
  const uA = norm(A.x - C.x, A.y - C.y);
  const uB = norm(B.x - C.x, B.y - C.y);
  const sq = vert ? 13 : 16;
  const r1 = { x: C.x + uA.x * sq, y: C.y + uA.y * sq };
  const r2 = { x: r1.x + uB.x * sq, y: r1.y + uB.y * sq };
  const r3 = { x: C.x + uB.x * sq, y: C.y + uB.y * sq };

  const colX = vert ? 135 : 464;
  const cw = vert ? 222 : 268;
  const cx0 = colX - cw / 2;
  const cy0 = vert ? 270 : 72;
  const eqY = vert ? 390 : 242;
  const ansY = vert ? 416 : 276;

  const secPath = (
    v: { x: number; y: number },
    t1: { x: number; y: number },
    t2: { x: number; y: number },
    sr: number,
  ) => {
    const d1 = norm(t1.x - v.x, t1.y - v.y);
    const d2 = norm(t2.x - v.x, t2.y - v.y);
    const s1 = { x: v.x + d1.x * sr, y: v.y + d1.y * sr };
    const s2 = { x: v.x + d2.x * sr, y: v.y + d2.y * sr };
    const sweep = d1.x * d2.y - d1.y * d2.x >= 0 ? 1 : 0;
    return `M${v.x} ${v.y} L${s1.x} ${s1.y} A${sr} ${sr} 0 0 ${sweep} ${s2.x} ${s2.y} Z`;
  };

  const level =
    sceneKind === "q16_b1"
      ? 1
      : sceneKind === "q16_b2"
        ? 2
        : sceneKind === "q16_b3"
          ? 3
          : sceneKind === "q16_b4"
            ? 4
            : 5;

  const show2x = level >= 2 && level <= 4;
  const showSemi = level >= 3 && level <= 4;
  const showEq = level === 4;
  const isTrap = sceneKind === "q16_b5";
  const isCheck = sceneKind === "q16_b6";

  // Position of 3x label visually reacts to visualEffects.nudge3x!
  const label3xX = visualEffects.nudge3x ? B.x - (vert ? 40 : 54) : B.x - (vert ? 54 : 74);
  const label3xY = visualEffects.nudge3x ? B.y + 10 : B.y + 28;
  const cardFill = wire || styleKit.transparent ? "none" : styleKit.bg === "#F5F3EC" ? "#FFFEFA" : "#181e2c";
  const cardStroke = wire ? "#334155" : styleKit.bg === "#F5F3EC" ? "#D4DAE0" : "#2e374c";

  return renderStageSvg(
    <>
      {visualEffects.pulseCircle && sceneKind === "q16_b1" && (
        <circle cx={cx} cy={cy} r={r + 5} fill="none" stroke="#fbbf24" strokeWidth={5} strokeOpacity={0.45} />
      )}

      {isTrap ? (
        <>
          <circle cx={cx} cy={cy} r={r} fill="none" stroke={ink} strokeWidth={3.6 * swScale} />
          <line x1={A.x + 12} y1={A.y - 36} x2={B.x - 10} y2={B.y - 36} stroke={acc} strokeWidth={4 * swScale} strokeDasharray="6 4" />
          <polygon points={`${A.x + 12},${A.y - 36} ${B.x - 10},${B.y - 36} ${C.x},${C.y}`} fill="none" stroke={ink} strokeWidth={3 * swScale} />
          <circle cx={cx} cy={cy} r="4.5" fill={hlCol} />
          <text x={cx + 8} y={cy + 4} fill={hlCol} fontFamily="Georgia,serif" fontStyle="italic" fontSize="13" fontWeight="700">O</text>
          <text x={colX} y={vert ? 290 : 120} textAnchor="middle" fill={acc} fontFamily="system-ui,sans-serif" fontSize="12" fontWeight="800" letterSpacing="1.2">
            MANIM · COMMON TRAP
          </text>
          <rect x={cx0} y={vert ? 310 : 140} width={cw} height={vert ? 68 : 82} rx="10" fill={cardFill} stroke={acc} strokeWidth="2" />
          <text x={colX} y={vert ? 338 : 173} textAnchor="middle" fill={acc} fontFamily="system-ui,sans-serif" fontSize={vert ? 11.5 : 14} fontWeight="800">
            Not a diameter → ≠ 90°
          </text>
          <text x={colX} y={vert ? 360 : 200} textAnchor="middle" fill={ink} fontFamily="system-ui,sans-serif" fontSize={vert ? 10 : 12}>
            Chord misses center O
          </text>
        </>
      ) : isCheck ? (
        <>
          <circle cx={cx} cy={cy} r={r} fill="none" stroke={sec} strokeWidth={3.8 * swScale} />
          <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={ter} strokeWidth={4 * swScale} />
          <circle cx={cx} cy={cy} r="4.5" fill={ter} />
          <text x={colX} y={vert ? 290 : 112} textAnchor="middle" fill={sec} fontFamily="system-ui,sans-serif" fontSize="12" fontWeight="800" letterSpacing="1.2">
            MANIM · QUICK CHECK
          </text>
          {["✓ Passes through O", "✓ Opposite angle = 90°", "✓ Interior sum = 180°"].map((line, i) => (
            <g key={line}>
              <rect x={cx0} y={(vert ? 308 : 132) + i * (vert ? 34 : 44)} width={cw} height={vert ? 28 : 34} rx="7" fill={cardFill} stroke={sec} strokeOpacity="0.5" />
              <text x={cx0 + 14} y={(vert ? 326 : 153) + i * (vert ? 34 : 44)} fill={ink} fontFamily="system-ui,sans-serif" fontSize={vert ? 10.5 : 12.5} fontWeight="700">
                {line}
              </text>
            </g>
          ))}
        </>
      ) : (
        <>
          {showSemi && (
            <>
              <path d={`M${A.x} ${A.y} A${r} ${r} 0 0 0 ${B.x} ${B.y} Z`} fill={ter} fillOpacity={0.14} />
              <path d={`M${A.x} ${A.y} A${r} ${r} 0 0 0 ${B.x} ${B.y}`} fill="none" stroke={ter} strokeWidth={4.5 * swScale} strokeDasharray={dash} />
            </>
          )}
          {show2x && (
            <>
              <path d={secPath(A, C, B, vert ? 25 : 34)} fill={acc} fillOpacity={0.34} />
              <path d={secPath(B, A, C, vert ? 24 : 32)} fill={sec} fillOpacity={0.34} />
            </>
          )}
          {showSemi && (
            <path d={`M${r1.x} ${r1.y} L${r2.x} ${r2.y} L${r3.x} ${r3.y}`} fill="none" stroke={ter} strokeWidth={2.8 * swScale} />
          )}
          <circle cx={cx} cy={cy} r={r} fill="none" stroke={ink} strokeWidth={3.8 * swScale} strokeDasharray={dash} />
          <polygon points={`${A.x},${A.y} ${B.x},${B.y} ${C.x},${C.y}`} fill="none" stroke={ink} strokeWidth={3.4 * swScale} strokeDasharray={dash} />
          <circle cx={cx} cy={cy} r="3.5" fill={ink} />
          <text x={A.x - 16} y={A.y + 4} fill={ink} fontFamily="Georgia,serif" fontStyle="italic" fontSize="14" fontWeight="600">A</text>
          <text x={B.x + 10} y={B.y + 5} fill={ink} fontFamily="Georgia,serif" fontStyle="italic" fontSize="14" fontWeight="600">B</text>
          <text x={C.x - 4} y={C.y + 17} fill={ink} fontFamily="Georgia,serif" fontStyle="italic" fontSize="14" fontWeight="600">C</text>

          {show2x && (
            <>
              <text x={A.x + (vert ? 26 : 38)} y={A.y + (vert ? 24 : 33)} fill={acc} fontFamily="Georgia,serif" fontStyle="italic" fontSize="14.5" fontWeight="700">
                2x
              </text>
              <text x={label3xX} y={label3xY} fill={sec} fontFamily="Georgia,serif" fontStyle="italic" fontSize="14.5" fontWeight="700">
                3x
              </text>
            </>
          )}

          {highlightKey === "2x" && halo(A.x + 42, A.y + 28, 26)}
          {highlightKey === "3x" && halo(label3xX + 8, label3xY - 5, 25)}
          {highlightKey === "90" && halo(C.x, C.y - 12, 22)}

          <text x={colX} y={cy0 - 16} textAnchor="middle" fill={ter} fontFamily="system-ui,sans-serif" fontSize="11" fontWeight="700" letterSpacing="1.4">
            CIRCLE THEOREM
          </text>

          {show2x && (
            <>
              <rect x={cx0} y={cy0} width={cw} height={vert ? 26 : 33} rx="6" fill={cardFill} stroke={cardStroke} />
              {visualEffects.goldAccent && (
                <rect x={cx0} y={cy0} width="5" height={vert ? 26 : 33} rx="2" fill="#fbbf24" />
              )}
              <text x={cx0 + 15} y={cy0 + (vert ? 17 : 21)} fill={ink} fontFamily="system-ui,sans-serif" fontSize={vert ? 10 : 12.2} fontWeight="700">
                Find the value of x
              </text>
            </>
          )}

          {showSemi && (
            <>
              <rect x={cx0} y={cy0 + (vert ? 33 : 43)} width={cw} height={vert ? 26 : 33} rx="6" fill={cardFill} stroke={cardStroke} />
              <text x={cx0 + 13} y={cy0 + (vert ? 50 : 64)} fill={ink} fontFamily="system-ui,sans-serif" fontSize={vert ? 9.5 : 11.6}>
                Angle in semicircle → ∠ACB = 90°
              </text>
            </>
          )}

          {showEq && (
            <>
              <text x={colX} y={eqY} textAnchor="middle" fontFamily="Georgia,serif" fontStyle="italic" fontSize={vert ? 15 : 20} fontWeight="600">
                <tspan fill={acc}>2x</tspan>
                <tspan fill={ink}> + </tspan>
                <tspan fill={sec}>3x</tspan>
                <tspan fill={ink}> + </tspan>
                <tspan fill={ter}>90</tspan>
                <tspan fill={ink}> = 180</tspan>
              </text>
              <rect x={colX - (vert ? 58 : 72)} y={ansY} width={vert ? 116 : 144} height={vert ? 32 : 40} rx="8" fill={sec} fillOpacity={0.18} stroke={sec} strokeWidth="2" />
              <text x={colX} y={ansY + (vert ? 21 : 26)} textAnchor="middle" fill={sec} fontFamily="Georgia,serif" fontStyle="italic" fontSize={vert ? 15 : 20} fontWeight="700">
                x = 18
              </text>
            </>
          )}
        </>
      )}
    </>,
  );
}
