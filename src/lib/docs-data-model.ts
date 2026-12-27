import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import * as schema from "@/lib/db/schema";

/** A table of the database, for the docs: what it holds, in Danish, and the group it is shown in. */
type TableDoc = { table: PgTable; text: string };

/** The database by area. Columns, types and keys are read from the schema itself, so they stay true. */
export const DATA_MODEL: { group: string; tables: TableDoc[] }[] = [
  {
    group: "Familien",
    tables: [
      { table: schema.allowedUsers, text: "De e-mails, der må logge ind, og om de er admin (kan give adgang og se Indstillinger). Fjernet adgang gemmes som inaktiv." },
      { table: schema.familyMembers, text: "Familiens medlemmer: rolle, farve, mad de kan lide og ikke lide, højde, udseende og ugeskema (JSON, mandag først)." },
    ],
  },
  {
    group: "Lister",
    tables: [
      { table: schema.todoLists, text: "Listerne. type er shopping, todo, wishlist, inventory eller plan. share_token er sat, mens listen er delt. event_date er planens dag." },
      { table: schema.todoItems, text: "Varerne på listerne, med link, pris og reservation på ønskesedler. I planer også tidspunkt, beskrivelse, ansvarlige (navne) og varen på indkøbslisten, opgaven hænger sammen med." },
      { table: schema.listItemHistory, text: "Hvad der er krydset af før: forslag, mens man skriver." },
      { table: schema.listItemTicks, text: "Hvilke dage en vare blev krydset af: til “Mangler vi?”." },
      { table: schema.groceryCategories, text: "Afdeling og emoji pr. vare, så Claude kun spørges én gang. key er varens tekst med små bogstaver." },
    ],
  },
  {
    group: "Tilbud",
    tables: [
      { table: schema.storeOffers, text: "Butikkernes tilbud fra Tjek. Erstattes ved hver hentning." },
      { table: schema.storeSyncs, text: "Hvornår hver butik sidst blev hentet, og den sidste fejl." },
      { table: schema.offerMatches, text: "Hvilke tilbud der passer til en vare (key som i grocery_categories). Gælder til næste hentning." },
      { table: schema.shopRatings, text: "Om webshopper er e-mærket, og deres stjerner der. Slås op igen efter 30 dage." },
    ],
  },
  {
    group: "Mad",
    tables: [
      { table: schema.mealPlanDays, text: "Én aftensmad pr. dato: ret, tid, hvem der er ude, opskrift og ingredienser (JSON)." },
      { table: schema.recipes, text: "Gemte opskrifter med ingredienser, trin, stjerner og tegning (JSON)." },
      { table: schema.cookTimers, text: "Timere i Lav mad: en push-besked sendes, når ends_at er nået." },
      { table: schema.pushSubscriptions, text: "Telefoner og browsere, der kan få push-beskeder." },
    ],
  },
  {
    group: "Claude",
    tables: [
      { table: schema.aiUsage, text: "Hvert kald til Claude: funktion, model, tokens og pris." },
      { table: schema.aiBalance, text: "Saldoen, som den sidst blev tastet ind (én række)." },
      { table: schema.aiCancellations, text: "AI-arbejde, der blev stoppet fra appen. Gemmes et døgn." },
    ],
  },
];

export type ColumnDoc = { name: string; type: string; key: boolean; nullable: boolean; references: string | null };

/** A table's columns as the schema defines them: name, SQL type, primary key, null and foreign key. */
export function describeTable(table: PgTable): { name: string; columns: ColumnDoc[] } {
  const config = getTableConfig(table);
  const compound = new Set(config.primaryKeys.flatMap((key) => key.columns.map((column) => column.name)));
  const references = new Map<string, string>();
  for (const foreignKey of config.foreignKeys) {
    const reference = foreignKey.reference();
    const target = getTableConfig(reference.foreignTable).name;
    reference.columns.forEach((column, index) => references.set(column.name, `${target}.${reference.foreignColumns[index].name}`));
  }
  return {
    name: config.name,
    columns: config.columns.map((column) => ({
      name: column.name,
      type: column.getSQLType(),
      key: column.primary || compound.has(column.name),
      nullable: !column.notNull,
      references: references.get(column.name) ?? null,
    })),
  };
}

/** Every table in the schema, so a table left out of DATA_MODEL shows up as missing. */
export const ALL_TABLES: PgTable[] = (Object.values(schema) as unknown[]).filter((value): value is PgTable => is(value, PgTable));
