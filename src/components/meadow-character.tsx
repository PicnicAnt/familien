import type { ActivityId } from "@/lib/activities";
import { HAIR_COLORS, type LookId } from "@/lib/looks";

/*
 * One family member on the meadow, drawn in a 40×58 box with the feet at y≈56. Everything
 * the member might do or wear is drawn here; meadow.css shows the prop of the activity
 * going on (`[data-activity=…]` on the walker) and moves the figure for it. Groups with
 * `meadow-facing` turn with the walking direction.
 */

const DARK = "#1b1e33";
const LEG = "#2b2f45";

export function Character({
  name,
  color,
  activities,
  looks,
}: {
  name: string;
  color: string;
  activities: ActivityId[];
  looks: LookId[];
}) {
  const skin = `color-mix(in oklab, ${color} 30%, #fff)`;
  const has = (activity: ActivityId) => activities.includes(activity);
  const wears = (look: LookId) => looks.includes(look);
  const hairLook = looks.find((look) => HAIR_COLORS[look]);
  const hair = hairLook ? HAIR_COLORS[hairLook] : undefined;
  const hat = wears("beanie") ? "beanie" : wears("sunhat") ? "sunhat" : wears("cap") ? "cap" : null;

  return (
    <svg width="40" height="58" viewBox="0 0 40 58" className="overflow-visible">
      <ellipse className="meadow-shadow" cx="20" cy="56" rx="11" ry="2.5" fill="rgba(0,0,0,0.25)" />

      {has("swing") && (
        <g className="meadow-prop meadow-prop-swing" stroke="#8a5a3c" strokeWidth="3" strokeLinecap="round">
          <line x1="-10" y1="57" x2="-2" y2="-16" />
          <line x1="50" y1="57" x2="42" y2="-16" />
          <line x1="-4" y1="-16" x2="44" y2="-16" />
        </g>
      )}
      {has("bike") && (
        <g className="meadow-prop meadow-prop-bike meadow-facing" fill="none" stroke="#c9d1e6" strokeWidth="2" strokeLinecap="round">
          {[5, 35].map((cx) => (
            <g key={cx}>
              <circle cx={cx} cy="49" r="7" stroke={LEG} strokeWidth="2.2" />
              <g className="meadow-wheel" strokeWidth="1" stroke="#8b93ab">
                <line x1={cx - 6} y1="49" x2={cx + 6} y2="49" />
                <line x1={cx} y1="43" x2={cx} y2="55" />
              </g>
            </g>
          ))}
          <path d="M5 49 L16 40 L29 40 L35 49 M16 40 L20 49 L29 40 M20 49 L5 49 M29 40 L31 33 M28 33 L34 33 M13 38 L19 38" />
        </g>
      )}
      {has("dog") && (
        <g className="meadow-prop meadow-prop-dog meadow-facing">
          <path d="M33 38 Q44 44 53 44" stroke="#e05a5a" strokeWidth="1" fill="none" />
          <line className="meadow-leg meadow-leg-a" x1="43" y1="50" x2="43" y2="55" stroke="#9c6633" strokeWidth="2" strokeLinecap="round" />
          <line className="meadow-leg meadow-leg-b" x1="51" y1="50" x2="51" y2="55" stroke="#9c6633" strokeWidth="2" strokeLinecap="round" />
          <path className="meadow-tail" d="M41 47 q-4 -3 -3 -7" stroke="#c98a4b" strokeWidth="2" fill="none" strokeLinecap="round" />
          <ellipse cx="47" cy="48" rx="7" ry="4" fill="#c98a4b" />
          <circle cx="54.5" cy="44" r="3.6" fill="#c98a4b" />
          <ellipse cx="53" cy="42" rx="1.6" ry="2.8" fill="#9c6633" />
          <circle cx="56" cy="43.5" r="0.8" fill={DARK} />
          <circle cx="58" cy="45" r="0.9" fill={DARK} />
        </g>
      )}

      <g className="meadow-figure">
        {has("swing") && (
          <g className="meadow-prop meadow-prop-swing">
            <line x1="12" y1="-16" x2="12" y2="45" stroke="#d8c3a5" strokeWidth="1" />
            <line x1="28" y1="-16" x2="28" y2="45" stroke="#d8c3a5" strokeWidth="1" />
            <rect x="8" y="44" width="24" height="3" rx="1.5" fill="#8a5a3c" />
          </g>
        )}
        {has("jumprope") && (
          <path className="meadow-prop meadow-prop-jumprope meadow-rope" d="M7 38 Q20 -14 33 38" stroke="#ffcf5a" strokeWidth="1.6" fill="none" />
        )}
        {wears("umbrella") && (
          <g className="meadow-umbrella">
            <line x1="33" y1="38" x2="33" y2="-6" stroke={LEG} strokeWidth="1.4" />
            <path d="M13 -4 Q33 -26 53 -4 Q48 -8 43 -4 Q38 -8 33 -4 Q28 -8 23 -4 Q18 -8 13 -4 Z" fill={color} />
          </g>
        )}

        <g className="meadow-bob">
          <line className="meadow-leg meadow-leg-a" x1="16" y1="42" x2="16" y2="54" stroke={LEG} strokeWidth="4" strokeLinecap="round" />
          <line className="meadow-leg meadow-leg-b" x1="24" y1="42" x2="24" y2="54" stroke={LEG} strokeWidth="4" strokeLinecap="round" />
          <line className="meadow-arm meadow-arm-a" x1="10" y1="28" x2="7" y2="38" stroke={color} strokeWidth="4" strokeLinecap="round" />
          <line className="meadow-arm meadow-arm-b" x1="30" y1="28" x2="33" y2="38" stroke={color} strokeWidth="4" strokeLinecap="round" />
          <rect x="9" y="24" width="22" height="21" rx="8" fill={color} />
          <text x="20" y="39" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff" fontFamily="inherit">
            {name[0]}
          </text>
          {wears("long") && <path d="M8 14 Q8 1 20 1 Q32 1 32 14 L33 28 Q20 31 7 28 Z" fill={hair ?? HAIR_COLORS.brown} />}
          <circle cx="20" cy="13" r="11" fill={skin} />
          {hair && <path d="M9 12 Q9 1 20 1.5 Q31 1 31 12 Q26 6 20 7 Q14 6 9 12 Z" fill={hair} />}
          {wears("beard") && (
            <path d="M10 14 Q11 25 20 25 Q29 25 30 14 Q27 19.5 20 19.5 Q13 19.5 10 14 Z" fill={hair ?? HAIR_COLORS.brown} />
          )}
          {/* The face looks the way the member walks. */}
          <g className="meadow-face">
            <circle className="meadow-eye" cx="16.5" cy="12" r="1.5" fill={DARK} />
            <circle className="meadow-eye" cx="23.5" cy="12" r="1.5" fill={DARK} />
            <path className="meadow-eye-closed" d="M15 12 q1.5 1.2 3 0 M22 12 q1.5 1.2 3 0" stroke={DARK} strokeWidth="1.1" fill="none" />
            <path d="M16.5 16.5 q3.5 2.6 7 0" stroke={DARK} strokeWidth="1.4" fill="none" strokeLinecap="round" />
            <circle cx="13.5" cy="15.5" r="1.6" fill="#ff9aa8" opacity="0.55" />
            <circle cx="26.5" cy="15.5" r="1.6" fill="#ff9aa8" opacity="0.55" />
            {wears("glasses") && !wears("sunglasses") && (
              <g stroke={DARK} strokeWidth="1" fill="rgba(255,255,255,0.25)">
                <circle cx="16.5" cy="12" r="3" />
                <circle cx="23.5" cy="12" r="3" />
                <line x1="19.5" y1="12" x2="20.5" y2="12" />
              </g>
            )}
            {wears("sunglasses") && (
              <g fill={DARK}>
                <rect x="13" y="10" width="6.5" height="4.2" rx="2" />
                <rect x="20.5" y="10" width="6.5" height="4.2" rx="2" />
                <rect x="18.5" y="10.6" width="3" height="1" />
              </g>
            )}
            {has("phone") && <circle className="meadow-prop meadow-prop-phone" cx="20" cy="14" r="7" fill="#8fd3ff" opacity="0.2" />}
            {/* Behind the wheel: sunglasses on. On the bus: the phone's glow on the face. */}
            {has("car") && (
              <g className="meadow-prop meadow-prop-car" fill={DARK}>
                <rect x="13" y="10" width="6.5" height="4.2" rx="2" />
                <rect x="20.5" y="10" width="6.5" height="4.2" rx="2" />
                <rect x="18.5" y="10.6" width="3" height="1" />
              </g>
            )}
            {has("bus") && <circle className="meadow-prop meadow-prop-bus" cx="20" cy="15" r="7" fill="#8fd3ff" opacity="0.2" />}
          </g>
          {wears("bow") && hat !== "beanie" && (
            <path d="M24 2 L30 -1 L30 6 Z M30 2.5 L36 -1 L36 6 Z" fill="#ff6fa8" transform="translate(-2 1)" />
          )}
          {hat === "cap" && (
            <g className="meadow-facing">
              <path d="M9 9 Q9 0 20 0 Q31 0 31 9 Z" fill={color} />
              <rect x="27" y="7.5" width="11" height="2.5" rx="1.2" fill={color} />
            </g>
          )}
          {hat === "sunhat" && (
            <g>
              <ellipse cx="20" cy="5" rx="17" ry="3.2" fill="#e8c77a" />
              <path d="M11 5 Q11 -6 20 -6 Q29 -6 29 5 Z" fill="#e8c77a" />
              <rect x="11" y="1.5" width="18" height="2.5" fill="#e76f51" />
            </g>
          )}
          {hat === "beanie" && (
            <g>
              <path d="M9 10 Q9 -1 20 -1 Q31 -1 31 10 Z" fill="#e05a5a" />
              <rect x="8.5" y="7.5" width="23" height="3.5" rx="1.5" fill="#f2f2f2" />
              <circle cx="20" cy="-2" r="2.8" fill="#f2f2f2" />
              <rect x="10" y="21.5" width="20" height="5" rx="2.5" fill="#e05a5a" />
              <rect x="22" y="24" width="4.5" height="10" rx="2" fill="#e05a5a" />
            </g>
          )}
        </g>

        {has("computer") && (
          <g className="meadow-prop meadow-prop-computer">
            <rect x="10" y="27" width="20" height="12" rx="1.5" fill={LEG} />
            <rect className="meadow-screen" x="11.5" y="28.5" width="17" height="9" fill="#8fd3ff" />
            <rect x="7" y="38.5" width="26" height="3" rx="1.2" fill="#9aa3b8" />
          </g>
        )}
        {has("phone") && (
          <g className="meadow-prop meadow-prop-phone">
            <rect x="29" y="29" width="6.5" height="10.5" rx="1.5" fill={LEG} />
            <rect className="meadow-screen" x="30.2" y="30.3" width="4.1" height="7.6" rx="0.6" fill="#8fd3ff" />
          </g>
        )}
        {has("reading") && (
          <g className="meadow-prop meadow-prop-reading">
            <path d="M8 31 L20 33.5 L32 31 L32 42 L20 44.5 L8 42 Z" fill="#c0392b" />
            <path d="M9.5 31.8 L19.5 34 L19.5 43 L9.5 40.8 Z M20.5 34 L30.5 31.8 L30.5 40.8 L20.5 43 Z" fill="#fdf6e3" />
          </g>
        )}
        {has("guitar") && (
          <g className="meadow-prop meadow-prop-guitar">
            <line x1="18" y1="35" x2="3" y2="27" stroke="#6b3e1d" strokeWidth="2.5" strokeLinecap="round" />
            <ellipse cx="25" cy="38" rx="7.5" ry="5.5" fill="#b5651d" />
            <ellipse cx="19" cy="35.5" rx="5" ry="4.2" fill="#b5651d" />
            <circle cx="22" cy="37" r="1.7" fill={LEG} />
          </g>
        )}
        {has("bubbles") && (
          <g className="meadow-prop meadow-prop-bubbles" stroke="#bfe6ff" fill="none">
            <line x1="33" y1="38" x2="36" y2="30" strokeWidth="1.2" />
            <circle cx="36.5" cy="28" r="2.4" strokeWidth="1" />
          </g>
        )}
        {has("coffee") && (
          <g className="meadow-prop meadow-prop-coffee">
            <path d="M30 33 L37 33 L36.2 40 Q36 41 35 41 L32 41 Q31 41 30.8 40 Z" fill="#f2f2f2" />
            <path d="M37 34.5 Q40 34.5 40 37 Q40 39.5 36.5 39" stroke="#f2f2f2" strokeWidth="1.2" fill="none" />
            <rect x="30.6" y="33.6" width="5.8" height="1.4" fill="#6b3e1d" />
          </g>
        )}
        {has("icecream") && (
          <g className="meadow-prop meadow-prop-icecream">
            <path d="M30.5 35 L33.5 44 L36.5 35 Z" fill="#d9a066" />
            <circle cx="33.5" cy="33" r="3.4" fill="#ff9fc4" />
          </g>
        )}
      </g>

      {has("car") && (
        // The family's car, a black VW Touran: a tall people carrier with a long roof and a short
        // bonnet. In front of the figure, with the driver's head and shoulders in the side window.
        <g className="meadow-prop meadow-prop-car meadow-facing">
          <path
            fillRule="evenodd"
            d="M-14 48 L-14 7 Q-14 0 -7 0 L33 0 Q37 0 40 3 L47 17 Q55 19 56 26 L56 46 Q56 48 54 48 Z M5 4 L33 4 L39 21 L5 21 Z M11 0 L29 0 L29 4 L11 4 Z"
            fill="#1d2027"
          />
          {/* The sunroof open: its glass slid back onto the roof, the driver's head out in the air. */}
          <rect x="-6" y="-2.5" width="17" height="2.5" rx="1" fill="#3b4a63" />
          {/* Rear windows, tinted, and the line along the side. */}
          <path d="M-10 4 L1 4 L1 21 L-10 21 Q-11 21 -11 20 L-11 6 Q-11 4 -10 4 Z" fill="#3b4a63" opacity="0.8" />
          <path d="M-14 31 L56 31" stroke="#3a3f4a" strokeWidth="1.2" />
          <path d="M3 4 L3 21" stroke="#2c3039" strokeWidth="2" />
          <rect x="52" y="25" width="4" height="3" rx="1" fill="#ffe08a" />
          <rect x="-14" y="24" width="2.5" height="4" rx="1" fill="#e05a5a" />
          <rect x="-14" y="42" width="70" height="3" rx="1.5" fill="#2c3039" />
          {[-2, 43].map((cx) => (
            <g key={cx}>
              <circle cx={cx} cy="49" r="6.5" fill="#0d0f13" />
              <g className="meadow-wheel">
                <circle cx={cx} cy="49" r="3" fill="#a6adbd" />
                <line x1={cx - 5} y1="49" x2={cx + 5} y2="49" stroke="#5b637b" strokeWidth="1" />
                <line x1={cx} y1="44" x2={cx} y2="54" stroke="#5b637b" strokeWidth="1" />
              </g>
            </g>
          ))}
        </g>
      )}
      {has("swim") && (
        // In the water up to the chin, a wave in front, and splashes from the strokes.
        <g className="meadow-prop meadow-prop-swim">
          <g className="meadow-water">
            <path d="M-22 34 q4 -3 8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0 L50 58 L-22 58 Z" fill="#3aa0d8" opacity="0.88" />
            <path d="M-22 34 q4 -3 8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0" stroke="#bfe6ff" strokeWidth="1.2" fill="none" />
          </g>
          <g className="meadow-floaters" fill="#e6f6ff">
            <circle cx="6" cy="32" r="1.3" />
            <circle cx="34" cy="31" r="1.1" />
            <circle cx="30" cy="33" r="1.5" />
          </g>
        </g>
      )}
      {has("bus") && (
        // A bus with the passenger's head and shoulders in its middle window.
        <g className="meadow-prop meadow-prop-bus meadow-facing">
          <path
            fillRule="evenodd"
            d="M-16 -4 Q-16 -8 -12 -8 L52 -8 Q58 -8 58 0 L58 50 L-16 50 Z M7 0 L33 0 L33 26 L7 26 Z"
            fill="#f4a63b"
          />
          <rect x="-12" y="0" width="15" height="14" rx="2" fill="#bfe6ff" opacity="0.7" />
          <rect x="37" y="0" width="17" height="14" rx="2" fill="#bfe6ff" opacity="0.7" />
          <rect x="-16" y="30" width="74" height="3" fill="#d9822b" />
          <rect x="54" y="38" width="4" height="4" rx="1" fill="#ffe08a" />
          {/* The passenger's phone, held up in the window. */}
          <rect x="22" y="17" width="6" height="9" rx="1.4" fill={LEG} />
          <rect className="meadow-screen" x="23.1" y="18.2" width="3.8" height="6.6" rx="0.5" fill="#8fd3ff" />
          {[-5, 45].map((cx) => (
            <g key={cx}>
              <circle cx={cx} cy="51" r="5.5" fill={DARK} />
              <g className="meadow-wheel">
                <circle cx={cx} cy="51" r="2.2" fill="#9aa3b8" />
                <line x1={cx - 4.5} y1="51" x2={cx + 4.5} y2="51" stroke="#5b637b" strokeWidth="1" />
              </g>
            </g>
          ))}
        </g>
      )}
      {has("car") && (
        // Music on, up through the open sunroof.
        <g className="meadow-prop meadow-prop-car meadow-notes" fill="#ffe08a" fontSize="10">
          <text x="18" y="-4">♪</text>
          <text x="24" y="-6">♫</text>
          <text x="14" y="-6">♪</text>
        </g>
      )}
      {/* Over the head while the schedule has them somewhere: money at work, letters at
          school, hearts in kindergarten (meadow.css shows the one for [data-place]). */}
      <g className="meadow-place meadow-place-work meadow-floaters" fill="#7ee0a1" fontWeight="800" fontSize="11">
        <text x="31" y="2">$</text>
        <text x="34" y="2">$</text>
        <text x="29" y="2">$</text>
      </g>
      <g className="meadow-place meadow-place-school meadow-floaters" fill="#9fc8ff" fontWeight="800" fontSize="10">
        <text x="31" y="2">A</text>
        <text x="34" y="2">B</text>
        <text x="29" y="2">C</text>
      </g>
      <g className="meadow-place meadow-place-kindergarten meadow-floaters" fill="#ff9fc4" fontSize="10">
        <text x="31" y="2">♥</text>
        <text x="34" y="2">★</text>
        <text x="29" y="2">♥</text>
      </g>

      {has("football") && (
        <g className="meadow-prop meadow-prop-football meadow-facing">
          <g className="meadow-ball">
            <circle cx="38" cy="52" r="4" fill="#fff" stroke={DARK} strokeWidth="0.8" />
            <path d="M38 50.2 L39.6 51.4 L39 53.2 L37 53.2 L36.4 51.4 Z" fill={DARK} />
          </g>
        </g>
      )}
      {has("kite") && (
        <g className="meadow-prop meadow-prop-kite meadow-facing">
          <path d="M7 36 Q-4 4 -18 -28" stroke="#e8e8e8" strokeWidth="0.6" fill="none" />
          <g className="meadow-kite">
            <path d="M-18 -50 L-10 -38 L-18 -24 L-26 -38 Z" fill="#ff6b6b" />
            <path d="M-18 -50 L-18 -24 M-26 -38 L-10 -38" stroke="#ffd166" strokeWidth="1" />
            <path d="M-18 -24 q3 4 0 7 q-3 4 0 7" stroke="#ffd166" strokeWidth="1" fill="none" />
          </g>
        </g>
      )}
      {(has("dance") || has("guitar")) && (
        <g className="meadow-prop meadow-prop-dance meadow-prop-guitar meadow-notes" fill="#ffe08a" fontSize="9">
          <text x="30" y="6">♪</text>
          <text x="4" y="2">♫</text>
        </g>
      )}
      {has("bubbles") && (
        <g className="meadow-prop meadow-prop-bubbles meadow-floaters" stroke="#bfe6ff" strokeWidth="0.8" fill="rgba(191,230,255,0.15)">
          <circle cx="39" cy="24" r="2.5" />
          <circle cx="40" cy="22" r="1.8" />
          <circle cx="38" cy="25" r="3" />
        </g>
      )}
      {has("coffee") && (
        <g className="meadow-prop meadow-prop-coffee meadow-floaters" stroke="#e8e8e8" strokeWidth="0.8" fill="none" strokeLinecap="round">
          <path d="M32 30 q-1.5 -2 0 -4" />
          <path d="M34.5 30 q-1.5 -2 0 -4" />
          <path d="M33 30 q1.5 -2 0 -4" />
        </g>
      )}
      {has("sleep") && (
        <g className="meadow-prop meadow-prop-sleep meadow-floaters" fill="#dfe6ff" fontWeight="700">
          <text x="44" y="34" fontSize="8">z</text>
          <text x="44" y="34" fontSize="6">z</text>
          <text x="44" y="34" fontSize="9">Z</text>
        </g>
      )}
    </svg>
  );
}
