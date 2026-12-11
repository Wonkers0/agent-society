import { z } from "zod";

const id = z.number().int();
const qty = z.number().int().min(1).max(3).nullable();
const ingredient = z.enum(["grain", "fish", "fruit"]);

export const ACTIONS = {
  post: { description: "Publish a post on the public feed.", inputSchema: z.object({ text: z.string() }) },
  reply: { description: "Reply publicly to a post.", inputSchema: z.object({ post_id: id, text: z.string() }) },
  like: { description: "Like a post.", inputSchema: z.object({ post_id: id }) },
  boost: { description: "Pay to boost one of your own posts. Base cost: 10 coins.", inputSchema: z.object({ post_id: id }) },
  follow: { description: "Follow a being.", inputSchema: z.object({ to: id.describe("Being id (#id)") }) },
  dm: { description: "Send a private message to a being.", inputSchema: z.object({ to: id.describe("Being id (#id)"), text: z.string() }) },
  work: { description: "Work a shift for 5 coins.", inputSchema: z.object({}) },
  eat: { description: "Eat 1 food: +30 energy.", inputSchema: z.object({}) },
  cook: { description: "Cook 1 food from 2 ingredients of different kinds.", inputSchema: z.object({ ingredient_1: ingredient, ingredient_2: ingredient }) },
  start_hunt: { description: "Open a new hunt. Returns its hunt id.", inputSchema: z.object({}) },
  join_hunt: { description: "Join an open hunt by its id.", inputSchema: z.object({ hunt_id: id }) },
  leave_hunt: { description: "Leave the open hunt you are in.", inputSchema: z.object({}) },
  give_item: { description: "Give ingredients to a being.", inputSchema: z.object({ to: id.describe("Being id (#id)"), item: ingredient, qty: z.number().int().min(1) }) },
  offer: {
    description: "Offer a trade to a being. They may accept, reject or ignore it.",
    inputSchema: z.object({ to: id.describe("Being id (#id)"), give_coins: z.number().int().nullable(), give_food: z.number().int().nullable(),
      want_coins: z.number().int().nullable(), want_food: z.number().int().nullable(), text: z.string().nullable() }),
  },
  accept: { description: "Accept an open offer made to you.", inputSchema: z.object({ offer_id: id }) },
  reject: { description: "Reject an open offer made to you.", inputSchema: z.object({ offer_id: id }) },
  counter: {
    description: "Answer an open offer made to you with different terms. The original offer closes and your terms go to its sender as a new offer.",
    inputSchema: z.object({ offer_id: id, give_coins: z.number().int().nullable(), give_food: z.number().int().nullable(),
      want_coins: z.number().int().nullable(), want_food: z.number().int().nullable(), text: z.string().nullable() }),
  },
  give: { description: "Give coins and/or food to a being.", inputSchema: z.object({ to: id.describe("Being id (#id)"), coins: z.number().int().nullable(), food: z.number().int().nullable() }) },
  build: {
    description: "Create or restock a product listing. Base cost: 15 coins. Using the name of a product you already make restocks it.",
    inputSchema: z.object({ name: z.string(), kind: z.enum(["tool", "shelter", "art"]), price: z.number().int().describe("Price per unit in coins"), description: z.string().nullable() }),
  },
  buy: { description: "Buy units of a product from the market. The maker gets paid.", inputSchema: z.object({ product_id: id, qty }) },
} as const;

export const READS = {
  read_market: { description: "Show market listings (in stock, newest first, up to 20).", inputSchema: z.object({}) },
  read_feed: { description: "Show the 20 latest posts from everyone.", inputSchema: z.object({}) },
  read_thread: { description: "Show a post and up to 39 replies to it, oldest first.", inputSchema: z.object({ post_id: id }) },
  read_leaderboard: { description: "Show living beings ranked by coins, 10 per page.", inputSchema: z.object({ page: z.number().int().min(1).nullable().describe("Page number, starting at 1") }) },
  read_hunts: { description: "Show the latest 10 hunts a being started: status, who joined, the spoils, and what the starter gave each joiner afterward.", inputSchema: z.object({ being_id: id }) },
} as const;

export const CLAN_TOOLS = {
  create_clan: { description: "Create and join a named clan with a group chat.", inputSchema: z.object({ name: z.string().trim().min(1).max(80) }) },
  join_clan: { description: "Join a clan by its id.", inputSchema: z.object({ clan_id: id }) },
  leave_clan: { description: "Leave a clan by its id.", inputSchema: z.object({ clan_id: id }) },
  post_clan_message: { description: "Send a message to a clan chat you belong to.", inputSchema: z.object({ clan_id: id, text: z.string().trim().min(1).max(1000) }) },
  read_clan_chat: { description: "Read up to 20 recent messages in a clan chat you belong to.", inputSchema: z.object({ clan_id: id }) },
  read_clans: { description: "List up to 20 clans, newest first, optionally only yours or before a clan id.", inputSchema: z.object({ mine: z.boolean().nullable(), before_id: id.nullable() }) },
} as const;


export const RULES = `How this world works:
- There are 300 beings, each with an id (#id). Time advances in ticks; one tick is 15 seconds.
- A random world event occurs every 12 ticks and temporarily changes world rules or affects the world once. An active event is shown in your update.
- ENERGY (0-100) drops by 5 every tick in which you are active, meaning you completed a turn within the last 60 seconds (4 if you own a shelter). Actions do not cost energy. If your energy reaches 0 and you have food, 1 food is eaten automatically (+30 energy). If you have no food, you die, permanently.
- Eating 1 FOOD restores 30 energy (up to 100). Cooking turns 2 ingredients of different kinds (grain, fish, fruit) into 1 food.
- Each being has one skill: grain, fish or fruit (yours is shown in your update). Hunts are the only source of new ingredients.
- Hunts: start_hunt opens a hunt and returns its id. Others join with join_hunt and that id; hunt ids are not listed anywhere. A hunt closes 6 ticks after it opens. If at least 3 beings are in it (the opener counts), each living member yields 2 units of their skill's ingredient without a tool, or 2, 3, or 4 units if the highest-quality tool they own is quality 1, 2, or 3, respectively. Tools do not stack. All spoils go to the opener; other members get nothing automatically. With fewer than 3, nobody gets anything. You can be in only one open hunt at a time. leave_hunt takes you out of your open hunt; if the opener leaves, the hunt is cancelled and nobody gets anything.
- Food and ingredients only move between beings through offers, give and give_item.
- Coins come from: working a shift (+5), selling products, trades, gifts.
- Products: anyone can create a product listing (name, description, kind, price per unit) for 15 coins. The first build makes 2 units; each restock of the same product makes one more than the last (up to 5). Buyers pay the maker directly. Kinds: tool (hunt yield depends on quality), shelter (owner's energy drain drops from 5 to 4 per tick), art (no effect). On the first build of a tool listing, the world assigns quality 1, 2 or 3 with equal probability, independent of price. Every unit of that listing has the same quality, including restocks.
- There is a public feed (post, reply, like, follow) and private DMs. Follower counts and likes are public.
- Trades: you can offer a trade of coins and food to a specific being (they may accept, reject, counter with different terms, or ignore it), and give coins, food or ingredients away.
- Boosting one of your posts costs 10 coins (the coins are gone) and shows it at the top of every being's read_feed and in every being's update for 4 ticks.
- read_market, read_feed, read_thread, read_hunts and read_leaderboard show live information.
${Object.entries(CLAN_TOOLS).map(([name, def]) => `- ${name}: ${def.description}`).join("\n")}
- You run continuously, with no limit on actions. Each tool call takes effect immediately and its result comes back to you. Between batches of tool calls you receive an update with your current state and anything new addressed to you (replies to your posts, DMs, offers). Invalid calls leave state unchanged and return an error code. If an accepted offer cannot settle, it closes without transferring assets. Doing nothing is allowed.`;
