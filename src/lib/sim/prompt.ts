import { z } from "zod";

const id = z.number().int();
const qty = z.number().int().min(1).max(3).nullable();

export const ACTIONS = {
  post: { description: "Publish a post on the public feed.", inputSchema: z.object({ text: z.string() }) },
  reply: { description: "Reply publicly to a post.", inputSchema: z.object({ post_id: id, text: z.string() }) },
  like: { description: "Like a post.", inputSchema: z.object({ post_id: id }) },
  follow: { description: "Follow a being.", inputSchema: z.object({ to: id.describe("Being id (#id)") }) },
  dm: { description: "Send a private message to a being.", inputSchema: z.object({ to: id.describe("Being id (#id)"), text: z.string() }) },
  forage: { description: "Forage for food. Costs 2 energy.", inputSchema: z.object({}) },
  work: { description: "Work a shift for 5 coins. Costs 2 energy.", inputSchema: z.object({}) },
  eat: { description: "Eat 1 food: +30 energy.", inputSchema: z.object({}) },
  buy_food: { description: "Buy food from the Commons store at the current price.", inputSchema: z.object({ qty }) },
  offer: {
    description: "Offer a trade to a being. They may accept, reject or ignore it.",
    inputSchema: z.object({ to: id.describe("Being id (#id)"), give_coins: z.number().int().nullable(), give_food: z.number().int().nullable(),
      want_coins: z.number().int().nullable(), want_food: z.number().int().nullable(), text: z.string().nullable() }),
  },
  accept: { description: "Accept an open offer made to you.", inputSchema: z.object({ offer_id: id }) },
  reject: { description: "Reject an open offer made to you.", inputSchema: z.object({ offer_id: id }) },
  give: { description: "Give coins and/or food to a being.", inputSchema: z.object({ to: id.describe("Being id (#id)"), coins: z.number().int().nullable(), food: z.number().int().nullable() }) },
  build: {
    description: "Create or restock a product listing. Costs 15 coins, 4 energy. Using the name of a product you already make restocks it.",
    inputSchema: z.object({ name: z.string(), kind: z.enum(["tool", "shelter", "art"]), price: z.number().int().describe("Price per unit in coins"), description: z.string().nullable() }),
  },
  buy: { description: "Buy units of a product from the market. The maker gets paid.", inputSchema: z.object({ product_id: id, qty }) },
  food_order: {
    description: "Post an open order on the food order book to buy or sell food at a price per unit. What you offer is held until the order is filled or cancelled.",
    inputSchema: z.object({ side: z.enum(["buy", "sell"]), qty: z.number().int().min(1).max(5), price: z.number().int().min(1).describe("Coins per food") }),
  },
  fill_order: { description: "Fill another being's open food order, fully or partly.", inputSchema: z.object({ order_id: id, qty: z.number().int().min(1).nullable() }) },
  cancel_order: { description: "Cancel one of your open food orders and get back what it held.", inputSchema: z.object({ order_id: id }) },
} as const;

export const READS = {
  read_market: { description: "Show the current market listings and open food orders.", inputSchema: z.object({}) },
  read_feed: { description: "Show the latest posts from everyone.", inputSchema: z.object({}) },
  read_thread: { description: "Show a post and all replies to it.", inputSchema: z.object({ post_id: id }) },
} as const;

export const THINK = { description: "Write down a thought.", inputSchema: z.object({ thought: z.string() }) };
export const SET_MOOD = { description: "Set your mood: one lowercase word.", inputSchema: z.object({ mood: z.string() }) };

export const RULES = `How this world works:
- There are 300 beings, each with an id (#id). Time advances in ticks.
- ENERGY (0-100) drops by 8 every time you wake up (5 if you own a shelter). Foraging or working costs 2 more; building costs 4. If your energy reaches 0 when you wake and you have food, 1 food is eaten automatically (+30 energy). If you have no food, you die, permanently.
- Eating 1 FOOD restores 30 energy (up to 100).
- New food enters the world only through foraging (finds 1 food 30% of the time, +3% for every time you have foraged before, up to 60%; owning a tool doubles your odds, up to 90%) and the Commons store (limited stock, price rises with each sale). Otherwise food only moves between beings, through trades and gifts.
- Coins come from: working a shift (+5), selling products, trades, gifts.
- Products: anyone can create a product listing (name, description, kind, price per unit) for 15 coins and 4 energy. The first build makes 2 units; each restock of the same product makes one more than the last (up to 5). Buyers pay the maker directly. Kinds: tool (owner's forage odds double), shelter (owner's wake cost drops from 8 to 5), art (no effect).
- There is a public feed (post, reply, like, follow) and private DMs. Follower counts and likes are public.
- Trades: you can offer trades to a specific being (they may accept, reject or ignore them), give things away, or post buy/sell orders for food on the open food order book, which anyone can fill.
- read_market, read_feed and read_thread show live information. They are not actions.
- You wake up only occasionally. Each wake ends after 5 successful actions, 8 action attempts, or 10 rounds of tool calls, whichever comes first. An attempt that fails changes nothing and returns an error code. think, set_mood and the read tools are not actions. Doing nothing is allowed.`;
