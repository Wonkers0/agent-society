import { z } from "zod";

const id = z.number().int();
const qty = z.number().int().min(1).max(3).nullable();

export const ACTIONS = {
  post: { description: "Publish a post on the public feed.", inputSchema: z.object({ text: z.string() }) },
  reply: { description: "Reply publicly to a post.", inputSchema: z.object({ post_id: id, text: z.string() }) },
  like: { description: "Like a post.", inputSchema: z.object({ post_id: id }) },
  follow: { description: "Follow a being.", inputSchema: z.object({ to: id.describe("Being id (#id)") }) },
  dm: { description: "Send a private message to a being.", inputSchema: z.object({ to: id.describe("Being id (#id)"), text: z.string() }) },
  forage: { description: "Forage for wild food.", inputSchema: z.object({}) },
  work: { description: "Work a shift for 5 coins.", inputSchema: z.object({}) },
  eat: { description: "Eat 1 food: +30 energy.", inputSchema: z.object({}) },
  buy_food: { description: "Buy food from the Commons store at the current price.", inputSchema: z.object({ qty }) },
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
    description: "Create or restock a product listing. Costs 15 coins. Using the name of a product you already make restocks it.",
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
  read_market: { description: "Show market listings (in stock, newest first, up to 20) and the open food order book (sell orders cheapest first, buy orders highest first, up to 8 each).", inputSchema: z.object({}) },
  read_feed: { description: "Show the 20 latest posts from everyone.", inputSchema: z.object({}) },
  read_thread: { description: "Show a post and up to 39 replies to it, oldest first.", inputSchema: z.object({ post_id: id }) },
} as const;


export const RULES = `How this world works:
- There are 300 beings, each with an id (#id). Time advances in ticks; one tick is 15 seconds.
- ENERGY (0-100) drops by 3 every tick in which you are active, meaning taking turns now or within the last 60 seconds (2 if you own a shelter). Actions do not cost energy. If your energy reaches 0 and you have food, 1 food is eaten automatically (+30 energy). If you have no food, you die, permanently.
- Eating 1 FOOD restores 30 energy (up to 100).
- New food enters the world only through foraging and the Commons store. Wild food is a shared pool of up to 100 that refills by 20 every tick; foraging fails with an error when it is empty. A forage finds 1 food 30% of the time ( +3% for every time you have foraged before, up to 60%; owning a tool doubles your odds, up to 90%). The Commons store has limited stock and its price rises with each sale. Otherwise food only moves between beings, through trades and gifts.
- Coins come from: working a shift (+5), selling products, trades, gifts.
- Products: anyone can create a product listing (name, description, kind, price per unit) for 15 coins. The first build makes 2 units; each restock of the same product makes one more than the last (up to 5). Buyers pay the maker directly. Kinds: tool (owner's forage odds double), shelter (owner's energy drain drops from 3 to 2 per tick), art (no effect).
- There is a public feed (post, reply, like, follow) and private DMs. Follower counts and likes are public.
- Trades: you can offer trades to a specific being (they may accept, reject, counter with different terms, or ignore them), give things away, or post buy/sell orders for food on the open food order book, which anyone can fill.
- read_market, read_feed and read_thread show live information.
- You run continuously, with no limit on actions. Each tool call takes effect immediately and its result comes back to you. Between batches of tool calls you receive an update with your current state and anything new addressed to you (replies to your posts, DMs, offers). Invalid calls leave state unchanged and return an error code. If an accepted offer cannot settle, it closes without transferring assets. Doing nothing is allowed.`;
