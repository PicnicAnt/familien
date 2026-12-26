import type { SkyPhase, WeatherKind } from "@/lib/sky";

/*
 * The weather down on the grass (meadow.tsx): puddles with rain rings, a layer of snow,
 * flowers in the sun (closed for the night) and cloud shadows drifting over on grey days.
 * Positions are fixed numbers, so the server and the browser draw the same thing.
 * Animations are in meadow.css and stop with reduced motion.
 */

/** Where the puddles lie: % from the left, px above the floor, width in px. */
const PUDDLES = [
  [6, 10, 70],
  [30, 26, 46],
  [52, 6, 84],
  [76, 22, 56],
  [92, 4, 40],
] as const;

/** Flowers: % from the left, px above the floor, colour, size. */
const FLOWERS = [
  [3, 30, "#ffd166", 1],
  [11, 8, "#ff8fab", 0.9],
  [19, 40, "#ffffff", 0.8],
  [27, 14, "#c9baff", 1],
  [36, 34, "#ff8fab", 0.85],
  [44, 4, "#ffd166", 0.95],
  [53, 28, "#ffffff", 0.9],
  [61, 12, "#ff9f6b", 1],
  [69, 38, "#c9baff", 0.8],
  [78, 6, "#ffd166", 0.9],
  [86, 26, "#ff8fab", 1],
  [95, 16, "#ffffff", 0.85],
] as const;

/** One tile of snow over the grass blades, repeated across the screen. */
function snowCapImage(color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="12" viewBox="0 0 60 12"><path fill="${color}" d="M0 12 L0 7 Q7 1 15 6 Q22 2 30 6 Q38 0 45 5 Q53 2 60 7 L60 12 Z"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Snow lying on the whole strip of grass, blades included (drawn inside the grass). */
export function SnowCover({ phase }: { phase: SkyPhase }) {
  const snow = phase === "night" ? "#9eabc9" : phase === "evening" ? "#c9d3ea" : "#eef3fb";
  return (
    <div className="absolute inset-0">
      <div
        className="absolute inset-x-0 top-1 h-3 bg-repeat-x"
        style={{ backgroundImage: snowCapImage(snow), backgroundSize: "60px 12px" }}
      />
      <div
        className="absolute inset-x-0 top-3.5 bottom-0"
        style={{ background: `linear-gradient(180deg, ${snow} 0%, ${snow}cc 35%, ${snow}66 100%)` }}
      />
    </div>
  );
}

/** Puddles, flowers and cloud shadows on the part of the grass that shows (above the phone's menu). */
export function GroundWeather({ kind, phase }: { kind: WeatherKind; phase: SkyPhase }) {
  const night = phase === "night";
  const open = phase === "morning" || phase === "day";
  return (
    <div className="meadow-ground absolute inset-0 overflow-hidden">
      {kind === "rain" &&
        PUDDLES.map(([left, bottom, width], index) => (
          <span
            key={index}
            className="absolute rounded-[50%]"
            style={{
              left: `${left}%`,
              bottom,
              width,
              height: Math.round(width * 0.22),
              transform: "translateX(-50%)",
              background: night
                ? "radial-gradient(ellipse at 50% 40%, rgba(150,175,220,0.35), rgba(70,95,140,0.45))"
                : "radial-gradient(ellipse at 50% 40%, rgba(190,215,245,0.5), rgba(90,125,175,0.5))",
              boxShadow: "inset 0 1px 0 rgba(255,255,255,0.25)",
            }}
          >
            {/* Raindrops landing: rings that spread and fade, out of step with each other. */}
            {[0, 1].map((ring) => (
              <span
                key={ring}
                className="meadow-ripple absolute rounded-[50%] border border-[rgba(230,240,255,0.7)]"
                style={{
                  left: `${28 + ring * 30 - (index % 2) * 8}%`,
                  top: "22%",
                  width: "34%",
                  height: "56%",
                  animationDuration: `${1.4 + (index % 3) * 0.3}s`,
                  animationDelay: `${-((index * 0.7 + ring * 0.9) % 2)}s`,
                }}
              />
            ))}
          </span>
        ))}

      {kind === "clear" &&
        FLOWERS.map(([left, bottom, color, size], index) => (
          <svg
            key={index}
            className="meadow-flower absolute"
            width={Math.round(14 * size)}
            height={Math.round(22 * size)}
            viewBox="0 0 14 22"
            style={{
              left: `${left}%`,
              bottom,
              opacity: night ? 0.55 : 1,
              animationDuration: `${3 + (index % 4) * 0.6}s`,
              animationDelay: `${-((index * 0.8) % 3)}s`,
            }}
          >
            <path d="M7 22 Q6 16 7 9" stroke="#3f7a3a" strokeWidth="1.4" fill="none" />
            <path d="M7 17 Q3 14 2 15 Q4 18 7 17" fill="#4f8a45" />
            {open ? (
              <g fill={color}>
                <circle cx="7" cy="3.6" r="2.6" />
                <circle cx="10.3" cy="6" r="2.6" />
                <circle cx="9" cy="9.6" r="2.6" />
                <circle cx="5" cy="9.6" r="2.6" />
                <circle cx="3.7" cy="6" r="2.6" />
                <circle cx="7" cy="7" r="2" fill="#f4a72c" />
              </g>
            ) : (
              // Closed for the evening and the night.
              <path d="M7 4 Q10 7 8.5 10 L5.5 10 Q4 7 7 4 Z" fill={color} opacity="0.8" />
            )}
          </svg>
        ))}

      {kind === "cloudy" &&
        !night &&
        [0, 1, 2].map((index) => (
          <span
            key={index}
            className="meadow-shadow-drift absolute rounded-[50%] blur-lg"
            style={{
              left: 0,
              bottom: 4 + index * 18,
              width: 220 - index * 40,
              height: 46 - index * 6,
              background: "rgba(5,20,20,0.5)",
              animationDuration: `${70 + index * 25}s`,
              animationDelay: `${-(index * 31 + 10)}s`,
            }}
          />
        ))}
    </div>
  );
}

const LEAF_COLORS = ["#d98a3d", "#c9603a", "#e0b04a", "#a8573a", "#8f9a45"];
/** From this wind (m/s) leaves blow along the ground. */
const LEAVES_FROM = 4;
/** Leaves lying on the grass in a calm. */
const RESTING_LEAVES = 7;

function Leaf({ index }: { index: number }) {
  const size = 11 + (index % 3) * 2;
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" className="block">
      <path d="M2 14C1 6 6 1 14 2c1 8-4 13-12 12z" fill={LEAF_COLORS[index % LEAF_COLORS.length]} />
      <path d="M1 15 11 5" stroke="rgba(60,30,15,0.55)" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

/** Leaves on the grass: they lie still in a calm; the harder it blows, the more of them tumble past, faster and higher. */
export function Leaves({ wind }: { wind: number }) {
  const blowing = wind >= LEAVES_FROM ? Math.min(16, Math.round(2 + wind * 0.6)) : 0;
  const resting = Math.max(0, RESTING_LEAVES - Math.floor(blowing / 2));
  const spot = (index: number) => 6 + ((index * 41) % 56);
  // Seconds across the screen, and how high they are thrown (px).
  const across = 60 / Math.max(wind, 1);
  const hop = Math.min(70, 6 + wind * 2.6);
  return (
    <>
      {Array.from({ length: resting }, (_, index) => (
        <span
          key={`rest${index}`}
          className="absolute"
          style={{ left: `${4 + ((index * 61.8) % 92)}%`, bottom: spot(index), transform: `rotate(${index * 73}deg)` }}
        >
          <Leaf index={index} />
        </span>
      ))}
      {Array.from({ length: blowing }, (_, index) => {
        const pace = across * (0.8 + (index % 5) * 0.12);
        const roll = 0.7 + (index % 4) * 0.17;
        return (
          <span
            key={`blow${index}`}
            className="sky-anim absolute left-0"
            style={{
              bottom: spot(index + 3),
              // Where it lies with reduced motion.
              transform: `translateX(${(index * 61.8) % 95}vw)`,
              animationName: "leaf-blow",
              animationDuration: `${pace.toFixed(2)}s`,
              animationDelay: `${(-pace * ((index * 0.618) % 1)).toFixed(2)}s`,
            }}
          >
            <span
              className="sky-anim block"
              style={{
                ["--hop" as string]: `${(-hop * (0.5 + (index % 3) * 0.25)).toFixed(0)}px`,
                animationName: "leaf-hop",
                animationDuration: `${roll.toFixed(2)}s`,
                animationTimingFunction: "ease-out",
                animationDirection: "alternate",
              }}
            >
              <span
                className="sky-anim block"
                style={{ animationName: "leaf-roll", animationDuration: `${(roll * 1.4).toFixed(2)}s` }}
              >
                <Leaf index={index} />
              </span>
            </span>
          </span>
        );
      })}
    </>
  );
}
