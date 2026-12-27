import packageJson from "../../package.json";

/**
 * Everything the app gets from outside: the services it talks to and the npm packages it is
 * built with. The flows in docs.ts name the ones they use (`uses`), and the documentation page
 * links both ways from that. Keep it in step when a service or package is added or removed.
 */
export type ServiceDoc = {
  id: string;
  name: string;
  url?: string;
  /** What the app gets from it. */
  text: string;
  /** What leaves the app or the phone. */
  sends: string;
  access: string;
  /** What happens when it doesn't answer. */
  down: string;
  /** Used by the whole app rather than by single flows. */
  everywhere?: string;
};

export const SERVICE_GROUPS = [
  {
    group: "Drift",
    services: [
      {
        id: "vercel",
        name: "Vercel",
        url: "https://vercel.com",
        text: "Kører appen på nettet og bygger en ny udgave, hver gang koden ændres.",
        sends: "Al trafik til appen går gennem Vercel. Nøglerne til de andre tjenester ligger som miljøvariabler her.",
        access: "Gratis (Hobby, til privat brug)",
        down: "Appen kan ikke åbnes.",
        everywhere: "Hele appen",
      },
      {
        id: "neon",
        name: "Neon",
        url: "https://neon.com",
        text: "Databasen (Postgres): lister, madplan, opskrifter, medlemmer, tilbud, adgang og forbrug. Kalenderen ligger ikke her.",
        sends: "Alt, der gemmes i appen, undtagen små ting, der kun huskes på telefonen.",
        access: "Gratis plan, sat op gennem Vercel",
        down: "Siderne kan ikke hente eller gemme noget.",
        everywhere: "Hele appen (se Datamodel)",
      },
      {
        id: "github",
        name: "GitHub",
        url: "https://github.com",
        text: "Gemmer koden og dens historik. Vercel henter nye udgaver herfra.",
        sends: "Kun koden, ingen data fra databasen.",
        access: "Gratis",
        down: "Appen kører videre, men kan ikke opdateres.",
      },
      {
        id: "google-fonts",
        name: "Google Fonts",
        url: "https://fonts.google.com",
        text: "Skrifttyperne Outfit og Quicksand. De hentes, når appen bygges, og ligger derefter i appen selv.",
        sends: "Intet fra telefonen.",
        access: "Gratis, uden nøgle",
        down: "Kun en ny udgave kan blive forsinket.",
        everywhere: "Hele appen",
      },
    ],
  },
  {
    group: "Google",
    services: [
      {
        id: "google-login",
        name: "Google-login",
        url: "https://console.cloud.google.com",
        text: "Bekræfter, hvem der logger ind. Hvem der må komme ind, står i appens egen liste.",
        sends: "Google ser, at I logger ind. Appen får navn og e-mail tilbage.",
        access: "Gratis, OAuth-klient i Google Cloud",
        down: "Nye logins virker ikke. Er du allerede logget ind, mærker du det ikke.",
      },
      {
        id: "google-kalender",
        name: "Google Kalender",
        url: "https://developers.google.com/workspace/calendar",
        text: "Familiens fælles kalender. Appen kan kun læse den.",
        sends: "Kun forespørgslen om aftalerne de næste 60 dage. Svaret huskes i 5 minutter.",
        access: "Gratis, servicekonto, som kalenderen er delt med",
        down: "Kalenderen viser en fejl; resten af appen virker.",
      },
    ],
  },
  {
    group: "AI",
    services: [
      {
        id: "claude",
        name: "Claude (Anthropic)",
        url: "https://platform.claude.com",
        text: "Alle AI-funktioner. Claude søger også på nettet og henter sider for appen, når en funktion har det som værktøj.",
        sends: "Det, der står under hver funktions prompt, fx varenavne, madpræferencer med navne, hvem der er hjemme, eller et billede.",
        access: "Betales efter forbrug (se Forbrug), med API-nøgle",
        down: "AI-funktionerne melder fejl; lister, kalender og gemte opskrifter virker.",
      },
      {
        id: "talegenkendelse",
        name: "Browserens talegenkendelse",
        text: "Laver tale om til tekst på dansk, før teksten sendes til Claude.",
        sends: "Lyden fra mikrofonen, mens du taler. Chrome sender den normalt til Google.",
        access: "Gratis, indbygget i browseren",
        down: "Du kan skrive beskeden i stedet.",
      },
    ],
  },
  {
    group: "Vejr, tilbud og priser",
    services: [
      {
        id: "open-meteo",
        name: "Open-Meteo",
        url: "https://open-meteo.com",
        text: "Vejret nu og time for time de næste dage: temperatur, vejrtype, nedbør og vind.",
        sends: "Telefonens position, afrundet til ca. 1 km, hvis du har givet lov, ellers Aabybros. Telefonen spørger selv.",
        access: "Gratis til privat brug, uden nøgle",
        down: "Himlen følger kun tiden på dagen, og vejrudsigten mangler.",
      },
      {
        id: "tjek",
        name: "Tjek (eTilbudsavis)",
        url: "https://etilbudsavis.dk",
        text: "Ugens tilbud fra Rema 1000, Netto, 365discount og Meny, med billeder.",
        sends: "Kun hvilke butikker, der spørges om. Billederne henter telefonen direkte fra Tjek.",
        access: "Gratis, uden nøgle. Uofficielt API, så det kan ændre sig uden varsel",
        down: "De sidste hentede tilbud bruges.",
      },
      {
        id: "pricerunner",
        name: "PriceRunner",
        url: "https://www.pricerunner.dk",
        text: "Hvor et ønske kan købes billigst.",
        sends: "Ønskets tekst, gennem Claudes websøgning.",
        access: "Almindelige websider, ingen aftale eller nøgle",
        down: "“Find side” finder ikke noget link.",
      },
      {
        id: "emaerket",
        name: "e-mærket",
        url: "https://www.emaerket.dk/webshops/",
        text: "Om en butik på ønskesedlen er godkendt til sikker handel, og kundernes stjerner, hvis butikken samler dem dér. Huskes i 30 dage.",
        sends: "Butikkens domæne, fx proshop.dk, fra appens server.",
        access: "Offentlige certifikatsider, som deres robots.txt tillader at læse. Ingen aftale eller nøgle",
        down: "Ønsket vises uden e-mærket, og det prøves igen, næste gang listen åbnes.",
      },
      {
        id: "trustpilot",
        name: "Trustpilot",
        url: "https://dk.trustpilot.com",
        text: "Butikkernes anmeldelser. Appen linker kun til dem og henter intet selv.",
        sends: "Intet, før du trykker på linket. Så åbner din egen browser butikkens side.",
        access: "Almindeligt link",
        down: "Linket virker ikke, men resten gør.",
      },
      {
        id: "websider",
        name: "Opskriftssider og webbutikker",
        text: "Den side, et link peger på: opskriftens ingredienser og trin, eller en vares pris.",
        sends: "Kun selve forespørgslen på siden, fra appens server.",
        access: "Almindelige websider",
        down: "Opskriften eller prisen bliver ikke læst; du kan skrive den selv.",
      },
    ],
  },
  {
    group: "Beskeder",
    services: [
      {
        id: "minutkald",
        name: "Ekstern tidsplan (fx cron-job.org)",
        url: "https://cron-job.org",
        text: "Kalder appen hvert minut, så timere kan ringe til tiden. Vercels gratis plan kan kun gøre det én gang om dagen.",
        sends: "Intet om jer: tjenesten får kun at vide, hvor mange beskeder der blev sendt.",
        access: "Gratis, med en hemmelig nøgle",
        down: "Timere ringer kun, mens Lav mad er åben.",
      },
      {
        id: "push",
        name: "Telefonens push-tjeneste",
        text: "Leverer beskeden til telefonen: Googles til Chrome på Android, Apples til iPhone.",
        sends: "Beskedens tekst (retten og trinnet), krypteret, så kun telefonen kan læse den.",
        access: "Gratis, med appens egne VAPID-nøgler",
        down: "Timere ringer kun, mens Lav mad er åben.",
      },
    ],
  },
] as const satisfies { group: string; services: ServiceDoc[] }[];

export type PackageDoc = {
  /** For links from the flows. */
  id: string;
  /** Names in package.json that belong together. */
  names: string[];
  text: string;
  everywhere?: string;
};

export const PACKAGE_GROUPS = [
  {
    group: "Pakker i appen",
    packages: [
      { id: "next", names: ["next"], text: "Rammen om appen: sider, server og cache.", everywhere: "Hele appen" },
      { id: "react", names: ["react", "react-dom"], text: "Tegner brugerfladen.", everywhere: "Hele appen" },
      { id: "drizzle", names: ["drizzle-orm"], text: "Læser og skriver i databasen med typer fra skemaet.", everywhere: "Hele appen (se Datamodel)" },
      { id: "neon-driver", names: ["@neondatabase/serverless"], text: "Forbindelsen til Neon over HTTPS.", everywhere: "Hele appen, når den kører på Vercel" },
      { id: "zod", names: ["zod"], text: "Tjekker det, der sendes til serveren, og svarene fra Claude.", everywhere: "Formularer og alle AI-funktioner" },
      { id: "anthropic-sdk", names: ["@anthropic-ai/sdk"], text: "Kaldene til Claude.", everywhere: "Alle AI-funktioner" },
      { id: "next-auth", names: ["next-auth"], text: "Auth.js: login og sessioner." },
      { id: "google-auth", names: ["google-auth-library"], text: "Servicekontoens adgang til Google Kalender." },
      { id: "web-push", names: ["web-push"], text: "Krypterer og sender push-beskeder." },
      {
        id: "dnd-kit",
        names: ["@dnd-kit/core", "@dnd-kit/sortable", "@dnd-kit/modifiers", "@dnd-kit/utilities"],
        text: "Træk varer op og ned på en liste.",
      },
      { id: "server-only", names: ["server-only"], text: "Stopper bygningen, hvis kode med nøgler er ved at havne i browseren.", everywhere: "Serverens kode" },
    ],
  },
  {
    group: "Pakker til udvikling",
    packages: [
      { id: "pglite", names: ["@electric-sql/pglite", "@electric-sql/pglite-socket", "pg"], text: "En lokal Postgres på udviklerens computer i stedet for Neon, og forbindelsen til den." },
      { id: "drizzle-kit", names: ["drizzle-kit"], text: "Laver ændringerne til databasen. Kører også, når Vercel bygger en ny udgave." },
      { id: "tailwind", names: ["tailwindcss", "@tailwindcss/turbopack"], text: "Udseendet: farver, afstande og layout, samlet når appen bygges." },
      { id: "typescript", names: ["typescript", "@types/node", "@types/pg", "@types/react", "@types/react-dom", "@types/web-push"], text: "Finder fejl i koden, før den kører." },
      { id: "eslint", names: ["eslint", "eslint-config-next"], text: "Tjekker koden for kendte fejl og dårlige vaner." },
      { id: "scripts", names: ["tsx", "dotenv"], text: "Kører de små programmer til databasen og læser de lokale nøgler." },
    ],
  },
] as const satisfies { group: string; packages: PackageDoc[] }[];

export type DependencyId =
  | (typeof SERVICE_GROUPS)[number]["services"][number]["id"]
  | (typeof PACKAGE_GROUPS)[number]["packages"][number]["id"];

const allPackages: PackageDoc[] = PACKAGE_GROUPS.flatMap((group): PackageDoc[] => [...group.packages]);

/** What a link to the dependency says. */
export const DEPENDENCY_NAMES = new Map<string, string>([
  ...SERVICE_GROUPS.flatMap((group) => group.services.map((service): [string, string] => [service.id, service.name])),
  ...allPackages.map((entry): [string, string] => [entry.id, entry.names.length > 1 && entry.id === "dnd-kit" ? "dnd-kit" : entry.names[0]]),
]);

const versions: Record<string, string> = { ...packageJson.dependencies, ...packageJson.devDependencies };

/** The version package.json asks for: "^4.6.7". */
export const packageVersion = (name: string): string | undefined => versions[name];

const described = new Set(allPackages.flatMap((entry) => entry.names));
/** In package.json but not described above, so the page can say so. */
export const UNDESCRIBED_PACKAGES = Object.keys(versions).filter((name) => !described.has(name));
export const DEPENDENCY_COUNTS = {
  services: SERVICE_GROUPS.reduce((sum, group) => sum + group.services.length, 0),
  packages: Object.keys(versions).length,
};
