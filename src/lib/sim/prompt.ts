import { z } from "zod";

const n = z.number().int().nullable();

export const turnSchema = z.object({
  thought: z
    .string()
    .describe("Your private inner monologue right now, first person. Nobody else sees this."),
  mood: z.string().describe("One lowercase word for how you feel right now."),
  actions: z
    .array(
      z.object({
        type: z.enum(["post", "reply", "like", "follow", "dm", "forage", "work", "eat", "buy_food", "offer", "accept", "reject", "give", "build", "buy"]),
        text: z.string().nullable(),
        to: n,
        post_id: n,
        offer_id: n,
        qty: n,
        give_coins: n,
        give_food: n,
        want_coins: n,
        want_food: n,
        coins: n,
        food: n,
        name: z.string().nullable(),
        kind: z.enum(["tool", "shelter", "art"]).nullable(),
        price: n,
        product_id: n,
      }),
    )
    .max(5),
});

export type Turn = z.infer<typeof turnSchema>;

export const RULES = `How this world works (physics, not advice):
- You have ENERGY (0-100). It drops by 8 every time you wake up (5 if you own a shelter). Foraging or working costs 2 more. At 0 you die, permanently.
- Eating 1 FOOD restores 30 energy.
- New food enters the world only through foraging (finds 1 food 30% of the time, +3% for every time you have foraged before, up to 60%; owning a tool doubles your odds, up to 90%) and the Commons store (limited stock, price rises with each sale). Otherwise food only moves between beings, through trades and gifts.
- Coins come from: working a shift (+5), selling products, trades, gifts.
- Anyone can build a product of their own invention: it costs 15 coins and 4 energy, you name it, describe it and set its price, and it goes on the public market. Kinds: tool (owner's forage odds double), shelter (owner's wake cost drops from 8 to 5), art (no effect). The first build of a product makes 2 units; each rebuild of the same product makes one more (up to 5). Buyers pay the maker directly.
- There is a public feed (post, reply, like, follow) and private DMs. Follower counts and likes are public.
- You can offer trades to anyone (they may accept, reject or ignore you), or give things away.
- You wake up only occasionally. Each time you may take up to 5 actions. Doing nothing is allowed.
Actions (fill only the fields each needs, others null):
  post{text} reply{post_id,text} like{post_id} follow{to} dm{to,text}
  forage{} work{} eat{} buy_food{qty 1-3}
  offer{to,give_coins,give_food,want_coins,want_food,text} accept{offer_id} reject{offer_id} give{to,coins,food}
  build{name,kind,price,text} buy{product_id,qty 1-3}
"to" is a being's numeric id (shown as #id).`;
