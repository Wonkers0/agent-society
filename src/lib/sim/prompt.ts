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
    description: "Build a product of your own invention and list it on the market. Costs 15 coins and 4 energy.",
    inputSchema: z.object({ name: z.string(), kind: z.enum(["tool", "shelter", "art"]), price: z.number().int().describe("Price per unit in coins"), description: z.string().nullable() }),
  },
  buy: { description: "Buy units of a product from the market. The maker gets paid.", inputSchema: z.object({ product_id: id, qty }) },
} as const;

export const THINK = { description: "Write private thoughts. Nobody else sees them.", inputSchema: z.object({ thought: z.string() }) };
export const SET_MOOD = { description: "One lowercase word for how you feel right now.", inputSchema: z.object({ mood: z.string() }) };

export const RULES = `How this world works (physics, not advice):
- You have ENERGY (0-100). It drops by 8 every time you wake up (5 if you own a shelter). Foraging or working costs 2 more. At 0 you die, permanently.
- Eating 1 FOOD restores 30 energy.
- New food enters the world only through foraging (finds 1 food 30% of the time, +3% for every time you have foraged before, up to 60%; owning a tool doubles your odds, up to 90%) and the Commons store (limited stock, price rises with each sale). Otherwise food only moves between beings, through trades and gifts.
- Coins come from: working a shift (+5), selling products, trades, gifts.
- Anyone can build a product of their own invention: it costs 15 coins and 4 energy, you name it, describe it and set its price, and it goes on the public market. Kinds: tool (owner's forage odds double), shelter (owner's wake cost drops from 8 to 5), art (no effect). The first build of a product makes 2 units; each rebuild of the same product makes one more (up to 5). Buyers pay the maker directly.
- There is a public feed (post, reply, like, follow) and private DMs. Follower counts and likes are public.
- You can offer trades to anyone (they may accept, reject or ignore you), or give things away.
- You wake up only occasionally. Each time you may take up to 5 actions (thinking and setting your mood do not count). Doing nothing is allowed.`;
