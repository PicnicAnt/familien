import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  jsonb,
  primaryKey,
  real,
  text,
  timestamp,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const familyRole = pgEnum("family_role", ["adult", "child"]);
/**
 * inventory: what the family has at home (fridge, cupboards), used by the meal plan.
 * plan: an occasion (New Year's Eve), with a programme and tasks, each with who does it.
 */
export const listType = pgEnum("list_type", ["shopping", "todo", "wishlist", "inventory", "plan"]);

/** Emails that are allowed to log in. Checked on every Google sign-in. */
export const allowedUsers = pgTable("allowed_users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  displayName: text("display_name").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  /** Admins give and take access (Indstillinger → Adgang). Martin and Emilie are, from the start. */
  isAdmin: boolean("is_admin").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const familyMembers = pgTable("family_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  role: familyRole("role").notNull(),
  /** Hex colour used to tag the member in the UI, e.g. "#2563eb". */
  color: text("color").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  /** Food preferences in free text, read by the meal planner. */
  foodAvoids: text("food_avoids").notNull().default(""),
  foodLikes: text("food_likes").notNull().default(""),
  favoriteDishes: text("favorite_dishes").notNull().default(""),
  /** What the member does on the grass at the bottom of the screen (ids in src/lib/activities.ts). */
  activities: text("activities").array().notNull().default([]),
  /** How the member looks there: hair, hats, glasses … (ids in src/lib/looks.ts). */
  looks: text("looks").array().notNull().default([]),
  /** Height in cm: how tall they are on the grass. Null: a usual height for an adult or a child. */
  heightCm: integer("height_cm"),
  /**
   * The week, Monday first: per day the blocks of work, kindergarten, lessons, breaks and SFO
   * (ScheduleBlock in src/lib/schedule.ts). What is on decides what they do on the grass.
   */
  schedule: jsonb("schedule")
    .$type<{ start: string; end: string; kind: string; subject?: string | null }[][]>()
    .notNull()
    .default([]),
});

export const todoLists = pgTable("todo_lists", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  type: listType("type").notNull(),
  /** Shown in the menu (bottom bar), by its name and icon. */
  showInMenu: boolean("show_in_menu").notNull().default(false),
  /** Icon key, see src/components/list-icons.tsx. */
  icon: text("icon").notNull().default("list"),
  sortOrder: integer("sort_order").notNull().default(0),
  /**
   * Set while the list is shared: anyone with /del/<token> may see it (read-only, except
   * reserving wishes). Null = not shared. Sharing again makes a new token.
   */
  shareToken: text("share_token").unique(),
  /** Plans: the day it is about. */
  eventDate: date("event_date"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const todoItems = pgTable(
  "todo_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listId: uuid("list_id")
      .notNull()
      .references(() => todoLists.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    /** Set by auto-sort when a fitting emoji exists. */
    emoji: text("emoji"),
    isDone: boolean("is_done").notNull().default(false),
    createdBy: uuid("created_by").references(() => allowedUsers.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    sortOrder: integer("sort_order").notNull().default(0),
    /** Wish lists: where the wish can be bought (http(s) URL). */
    link: text("link"),
    /** Whether the shop has the e-mærke; null until it is looked up. */
    linkCertified: boolean("link_certified"),
    /** The shop's stars from customers at e-mærket (only shops that collect reviews there). */
    linkRating: real("link_rating"),
    /** The shop's certificate page at e-mærket; null without the e-mærke. */
    linkReviews: text("link_reviews"),
    /** The price at that shop, in øre, from the price comparison "Find side" used (Prisjagt/PriceRunner). */
    linkPriceOre: integer("link_price_ore"),
    /** The price comparison page the price was read from. */
    linkPriceSource: text("link_price_source"),
    /** Wish lists: reserved by a visitor of the shared link, under this name. */
    reservedBy: text("reserved_by"),
    reservedAt: timestamp("reserved_at", { withTimezone: true }),
    /** SHA-256 of the guest cookie of the visitor who reserved the wish (or took the plan's task), so only they can undo it. */
    reservedGuest: text("reserved_guest"),
    /** Plans: when it happens ("18:00"), which makes it part of the programme. Null: a task. */
    time: text("time"),
    /** Plans: a few more words about it, under its text. */
    note: text("note"),
    /** Plans: the point in the programme this task belongs to. Null: it stands by itself. */
    parentId: uuid("parent_id").references((): AnyPgColumn => todoItems.id, { onDelete: "set null" }),
    /** Plans: the names of those who do it: family members, or friends without access to the app. */
    responsible: text("responsible").array().notNull().default([]),
    /** Plans: the item on the shopping list this task was put there as. They are ticked together. */
    shoppingItemId: uuid("shopping_item_id").references((): AnyPgColumn => todoItems.id, { onDelete: "set null" }),
  },
  (table) => [
    index("todo_items_list_id_idx").on(table.listId),
    index("todo_items_shopping_item_id_idx").on(table.shoppingItemId),
    index("todo_items_parent_id_idx").on(table.parentId),
  ],
);

/**
 * Store section per item text (lower-cased), so auto-sort only asks Claude
 * about items it hasn't seen before. Shared by all lists.
 */
export const groceryCategories = pgTable("grocery_categories", {
  key: text("key").primaryKey(),
  section: text("section").notNull(),
  /** null = not asked yet; "" = Claude found no fitting emoji. */
  emoji: text("emoji"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Items that have been ticked off on a list, used for autocomplete.
 * Kept when items are deleted or cleared.
 */
export const listItemHistory = pgTable(
  "list_item_history",
  {
    listId: uuid("list_id")
      .notNull()
      .references(() => todoLists.id, { onDelete: "cascade" }),
    /** Normalised text (see itemKey). */
    key: text("key").notNull(),
    /** The text as last written, shown in suggestions. */
    text: text("text").notNull(),
    emoji: text("emoji"),
    timesCompleted: integer("times_completed").notNull().default(1),
    lastCompletedAt: timestamp("last_completed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.listId, table.key] })],
);

/**
 * The days an item was ticked off on a list: one row per item and day (Copenhagen time),
 * however often it was ticked that day. Used for "Mangler vi?": things bought regularly
 * that are due again.
 */
export const listItemTicks = pgTable(
  "list_item_ticks",
  {
    listId: uuid("list_id")
      .notNull()
      .references(() => todoLists.id, { onDelete: "cascade" }),
    /** Normalised text, as list_item_history.key. */
    key: text("key").notNull(),
    day: date("day", { mode: "string" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.listId, table.key, table.day] })],
);

/** Current offers per store, fetched from Tjek and replaced on every sync. */
export const storeOffers = pgTable(
  "store_offers",
  {
    /** Tjek's offer id. */
    id: text("id").primaryKey(),
    storeId: text("store_id").notNull(),
    heading: text("heading").notNull(),
    description: text("description").notNull().default(""),
    quantity: text("quantity"),
    priceOre: integer("price_ore").notNull(),
    imageUrl: text("image_url"),
    /** Tjek's catalogue (tilbudsavis) id and its name, e.g. "Uge 51A". */
    catalogId: text("catalog_id"),
    catalogLabel: text("catalog_label"),
    runFrom: timestamp("run_from", { withTimezone: true }).notNull(),
    runTill: timestamp("run_till", { withTimezone: true }).notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
    /** The price without the offer, in øre, when known: from the store, or estimated by Claude. */
    normalOre: integer("normal_ore"),
    /** Where normalOre came from: "store", "estimate", or "none" (Claude had no good guess). Null: not looked at yet. */
    normalSource: text("normal_source"),
    /** Whether the offer can go into a dinner (Claude sorts each offer once). Null: not sorted yet. */
    dinner: boolean("dinner"),
  },
  (table) => [index("store_offers_store_id_idx").on(table.storeId)],
);

/** When each store's offers were last fetched, and the last error if it failed. */
export const storeSyncs = pgTable("store_syncs", {
  storeId: text("store_id").primaryKey(),
  syncedAt: timestamp("synced_at", { withTimezone: true }),
  attemptedAt: timestamp("attempted_at", { withTimezone: true }).notNull(),
  error: text("error"),
});

/**
 * Which current offers match a shopping-list item text (by categoryKey).
 * Valid until offers are fetched again (matched_at older than the last sync).
 */
export const offerMatches = pgTable("offer_matches", {
  key: text("key").primaryKey(),
  /** Matched offers with the estimated normal price. (Older rows hold plain id strings: treated as stale.) */
  offerIds: jsonb("offer_ids").$type<{ id: string; normalOre: number | null }[]>().notNull(),
  matchedAt: timestamp("matched_at", { withTimezone: true }).notNull(),
});

/** One dinner per day. Days without a row are empty (everyone home, normal cooking time). */
export const mealPlanDays = pgTable("meal_plan_days", {
  date: date("date", { mode: "string" }).primaryKey(),
  dish: text("dish").notNull().default(""),
  description: text("description").notNull().default(""),
  /** quick | normal | long | none (see src/lib/meal-types.ts) */
  cookingTime: text("cooking_time").notNull().default("normal"),
  /** Who is NOT home, so new family members count as home by default. */
  absentMemberIds: jsonb("absent_member_ids").$type<string[]>().notNull().default([]),
  /** A recipe found on the web for the dish (only URLs from real search results). */
  recipeUrl: text("recipe_url"),
  recipeTitle: text("recipe_title"),
  /** The recipe's method, step by step, read from its page. */
  recipeSteps: jsonb("recipe_steps").$type<string[]>().notNull().default([]),
  recipeServings: text("recipe_servings"),
  /** MealIngredient[] (see src/lib/meal-types.ts): name, matching offer, whether it's on the list. */
  ingredients: jsonb("ingredients")
    .$type<
      {
        name: string;
        amount?: string | null;
        offer: { storeId: string; heading: string; quantity: string | null; priceOre: number } | null;
        onList: boolean;
      }[]
    >()
    .notNull()
    .default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * AI work that was stopped from the app (a tap on its busy button). The work itself can't be
 * stopped once it runs, so it checks here before saving anything. Rows are kept a day.
 */
export const aiCancellations = pgTable("ai_cancellations", {
  /** The token the app sent along with the work. */
  token: text("token").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * What e-mærket says of the shops wishes link to. Kept so a shop is asked for at most every
 * 30 days, also when it isn't certified.
 */
export const shopRatings = pgTable("shop_ratings", {
  /** The shop's domain without "www.", e.g. "proshop.dk". */
  domain: text("domain").primaryKey(),
  /** Null: not looked up at e-mærket yet (rows from when the scores were Trustpilot's). */
  certified: boolean("certified"),
  /** Stars from customers at e-mærket, when the shop collects them there. */
  rating: real("rating"),
  /** The shop's certificate page. */
  reviewsUrl: text("reviews_url"),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One Claude request: what it was for, its tokens and what it cost (list price, USD). */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Which feature made the call, e.g. "find-shop" (see AI_FEATURES in src/lib/ai-usage.ts). */
    feature: text("feature").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    webSearches: integer("web_searches").notNull().default(0),
    costUsd: doublePrecision("cost_usd").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("ai_usage_created_at_idx").on(table.createdAt)],
);

/**
 * The Anthropic credit balance as last entered on the usage page (the API can't read it).
 * What is left is this minus the usage logged since. One row, id "main".
 */
export const aiBalance = pgTable("ai_balance", {
  id: text("id").primaryKey(),
  balanceUsd: doublePrecision("balance_usd").notNull(),
  setAt: timestamp("set_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * The family's saved recipes, kept from a day in the meal plan ("Gem opskrift"): the dish,
 * what to buy and, when one was found, the recipe from the web with its method.
 */
export const recipes = pgTable(
  "recipes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dish: text("dish").notNull(),
    description: text("description").notNull().default(""),
    /** quick | normal | long (see src/lib/meal-types.ts) */
    cookingTime: text("cooking_time").notNull().default("normal"),
    ingredients: jsonb("ingredients")
      .$type<{ name: string; amount?: string | null; emoji?: string | null }[]>()
      .notNull()
      .default([]),
    recipeUrl: text("recipe_url"),
    recipeTitle: text("recipe_title"),
    recipeSteps: jsonb("recipe_steps").$type<string[]>().notNull().default([]),
    recipeServings: text("recipe_servings"),
    /** The family's stars, 1-5, or null when not rated. Used by "Foreslå retter". */
    rating: integer("rating"),
    /**
     * A small line drawing of the dish (SVG path data on a 24 × 24 grid), drawn by Haiku.
     * Null: not drawn yet. Empty: drawing failed (the time icon shows instead).
     */
    drawing: jsonb("drawing").$type<string[]>(),
    /**
     * Found by the meal plan and not touched since: another recipe found for the same dish may
     * take its place. False once it is added, edited or rated by the family.
     */
    replaceable: boolean("replaceable").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("recipes_dish_idx").on(table.dish)],
);

/** A phone or browser that accepts push messages, per user (Web Push subscription). */
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => allowedUsers.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A cooking timer running on someone's phone: a push message goes out when it ends. */
export const cookTimers = pgTable(
  "cook_timers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => allowedUsers.id, { onDelete: "cascade" }),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    /** Where the message leads back to, e.g. /meals/2026-12-21/cook. */
    url: text("url").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (table) => [index("cook_timers_ends_at_idx").on(table.endsAt)],
);

export type AllowedUser = typeof allowedUsers.$inferSelect;
export type FamilyMember = typeof familyMembers.$inferSelect;
export type TodoList = typeof todoLists.$inferSelect;
export type TodoItem = typeof todoItems.$inferSelect;
