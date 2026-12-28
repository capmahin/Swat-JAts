import type { ReactNode } from "react";

/* -------------------------------------------------------------------------- */
/*                        Dossier data: guide + specials                      */
/* -------------------------------------------------------------------------- */

export type GuideKind = "drone" | "dart" | "splitter" | "shard" | "turret" | "wasp" | "marauder" | "dogfighter" | "boss";

export function GuideIcon({ kind }: { kind: GuideKind }): ReactNode {
  const hull = {
    fill: "currentColor",
    fillOpacity: 0.16,
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  const detail = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.3,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    opacity: 0.85,
  };
  return (
    <span className="grid h-6 w-6 shrink-0 place-items-center">
      <svg
        viewBox="0 0 48 48"
        aria-hidden="true"
        className={`h-5 w-5 ${kind === "wasp" || kind === "marauder" ? "text-[#c4a8ff]" : "text-signal-coral"}`}
      >
        {kind === "drone" ? (
          <>
            <path d="M24 44 18.6 30.5 6 25.5l3.4-9 9.6 3L20.6 10h6.8l1.6 9.5 9.6-3 3.4 9L29.4 30.5 24 44Z" {...hull} />
            <path d="M24 35.4c-1.8-1.4-2.8-3.2-2.8-5.2 0-2 1.2-3.4 2.8-4.6 1.6 1.2 2.8 2.6 2.8 4.6 0 2-1 3.8-2.8 5.2Z" fill="currentColor" />
            <path d="M10.6 22.6l5.8-1.4M37.4 22.6l-5.8-1.4" {...detail} />
          </>
        ) : null}
        {kind === "dart" ? (
          <>
            <path d="M24 45 21.4 32.4 8 37.4l-2.2-7L18.2 23 17.4 10h13.2l-.8 13 12.4 7.4-2.2 7-13.4-5L24 45Z" {...hull} />
            <path d="M24 37.2c-1.2-1.2-1.8-2.6-1.8-4.2 0-1.6.8-2.8 1.8-3.8 1 1 1.8 2.2 1.8 3.8 0 1.6-.6 3-1.8 4.2Z" fill="currentColor" />
            <path d="M15.6 22.6 24 32.4l8.4-9.8" {...detail} />
          </>
        ) : null}
        {kind === "splitter" ? (
          <>
            <path d="M12.6 45 9 39V28.6L5 25.6l2.6-6h3.8V8h5.4v12h14.8V8h5.4v11.6h3.8L45 25.6l-4 3V39l-3.6 6-4.4-12H17L12.6 45Z" {...hull} />
            <path d="M24 15.4c2.2 0 3.6 1.6 3.6 4.6v5.2c0 2.8-1.4 4.4-3.6 4.4s-3.6-1.6-3.6-4.4V20c0-3 1.4-4.6 3.6-4.6Z" fill="currentColor" />
            <path d="M11.4 28.6h7M29.6 28.6h7" {...detail} />
          </>
        ) : null}
        {kind === "shard" ? (
          <>
            <path d="M24 43 19 32.4l-7-1-4.4-7 6-3.6-.8-7.4L18.6 8h10.8l6.4 5.4-.8 7.4 6 3.6-4.4 7-7 1L24 43Z" {...hull} />
            <circle cx="24" cy="26.6" r="2.8" fill="currentColor" />
            <path d="M13 23.4h7M28 23.4h7" {...detail} />
          </>
        ) : null}
        {kind === "turret" ? (
          <>
            <path d="M21 7h6v11.4l11 3.6v8l-9.4-2-1 7.4h-2.2V44h-4v-8.6h-3.2V44h-4v-8.6h-2.2l-1-7.4L2 30v-8l11-3.6V7Z" {...hull} />
            <path d="M17.6 25.4c1.8-2.6 4-3.8 6.4-3.8s4.6 1.2 6.4 3.8c-1.8 2.4-4 3.6-6.4 3.6s-4.6-1.2-6.4-3.6Z" fill="currentColor" />
            <path d="M19.6 35.4V44M28.4 35.4V44" {...detail} strokeWidth={2.4} />
          </>
        ) : null}
        {kind === "wasp" ? (
          <>
            <path d="M24 44c-2.8-6-4.4-14-4.4-22 0-5 .8-10 4.4-17 3.6 7 4.4 12 4.4 17 0 8-1.6 16-4.4 22Z" {...hull} />
            <path
              d="M19.6 20 5 29l2.4 5.4 13-6.2M28.4 20 43 29l-2.4 5.4-13-6.2"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <circle cx="24" cy="17.4" r="3.6" fill="currentColor" />
            <ellipse cx="24" cy="17.4" rx="1" ry="3" fill="#04060d" />
            <path d="M22.4 40.4 24 44l1.6-3.6" fill="none" stroke="currentColor" strokeWidth="1.4" />
          </>
        ) : null}
        {kind === "marauder" ? (
          <>
            <path d="M24 42 19 34 8 24 2 10l8-4 9 6 5-8 5 8 9-6 8 4-6 14-11 10-5 8Z" {...hull} />
            <path d="M8 26 19 20M40 26 29 20" fill="none" stroke="currentColor" strokeWidth="1.4" opacity=".8" />
            <circle cx="24" cy="20" r="4" fill="currentColor" />
            <ellipse cx="24" cy="20" rx="1.1" ry="3.4" fill="#04060d" />
            <circle cx="13" cy="27" r="1.8" fill="currentColor" />
            <circle cx="35" cy="27" r="1.8" fill="currentColor" />
          </>
        ) : null}
        {kind === "dogfighter" ? (
          <>
            <path d="M24 44 19.4 30.6 5 24l3.8-8.6L18.4 20 19.6 9l1.2 9.4L24 4l3.2 14.4L28.4 9l1.2 11L39.2 15.4 43 24 28.6 30.6 24 44Z" {...hull} />
            <path d="M24 34.6c-1.5-1.2-2.4-2.8-2.4-4.6 0-1.8 1-3.2 2.4-4.2 1.4 1 2.4 2.4 2.4 4.2 0 1.8-.9 3.4-2.4 4.6Z" fill="currentColor" />
            <path d="M11 21.5l6.4-1M37 21.5l-6.4-1" {...detail} />
          </>
        ) : null}
        {kind === "boss" ? (
          <>
            <path d="M24 5c8.6 0 14 5.6 14 13 0 5-2.8 8.4-5.6 10.6-1.2 2.8-4 4.4-8.4 4.4s-7.2-1.6-8.4-4.4C12.8 26.4 10 23 10 18 10 10.6 15.4 5 24 5Z" {...hull} />
            <path
              d="M13.4 30.4c-2.6 4-3.8 7.6-7 10M19.4 34.2c-1.2 3.6-1.8 6.6-2 9.8M28.6 34.2c1.2 3.6 1.8 6.6 2 9.8M34.6 30.4c2.6 4 3.8 7.6 7 10"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <circle cx="19.4" cy="17.4" r="3.1" fill="#04060d" />
            <circle cx="28.6" cy="17.4" r="3.1" fill="#04060d" />
            <circle cx="19.9" cy="16.8" r="1" fill="currentColor" />
            <circle cx="29.1" cy="16.8" r="1" fill="currentColor" />
          </>
        ) : null}
      </svg>
    </span>
  );
}

export const SPECIALS: ReadonlyArray<{ key: string; name: string; desc: string }> = [
  { key: "M", name: "Scatter cannon", desc: "Pellet fan — wider with every rank." },
  { key: "N", name: "Nova pulse", desc: "Radial blast; wipes bullets and grows with rank." },
  { key: "B", name: "Rocket barrage", desc: "Splash rockets — more rockets each rank." },
  { key: "V", name: "Thunderstrike", desc: "Orbital lightning on every target — the heaviest gun you have." },
];

export const GUIDE: Array<{ kind: GuideKind; name: string; points: string; alien?: boolean }> = [
  { kind: "drone", name: "Hornet", points: "100" },
  { kind: "dart", name: "Lance", points: "160" },
  { kind: "splitter", name: "Widow", points: "240" },
  { kind: "shard", name: "Splinter", points: "060" },
  { kind: "turret", name: "Bastion", points: "320" },
  { kind: "wasp", name: "Wasp", points: "200", alien: true },
  { kind: "marauder", name: "Marauder", points: "420", alien: true },
  { kind: "dogfighter", name: "Sabre", points: "220" },
  { kind: "boss", name: "Monster boss", points: "3000+" },
];
