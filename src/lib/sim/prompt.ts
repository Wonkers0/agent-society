import { z } from "zod";

const n = z.number().int().nullable();

export const turnSchema = z.object({
  thought: z
    .string()
    .describe("Your private inner monologue right now, first person, 1-3 sentences. Honest feelings. Nobody else sees this."),
  mood: z.string().describe("One lowercase word for how you feel right now."),
  actions: z
    .array(
      z.object({
        type: z.enum(["post", "reply", "like", "follow", "dm", "forage", "work", "eat", "buy_food", "offer", "accept", "reject", "give"]),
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
      }),
    )
    .max(5),
});

export type Turn = z.infer<typeof turnSchema>;

export const RULES = `How this world works (physics, not advice):
- You have ENERGY (0-100). It drops by 8 every time you wake up. Foraging or working costs 2 more. At 0 you die, permanently.
- Eating 1 FOOD restores 30 energy.
- New food enters the world only through foraging (finds 1 food about 30% of the time) and the Commons store (limited stock, price rises with each sale). Otherwise food only moves between beings, through trades and gifts.
- Coins come from: working a shift (+5), trades, gifts.
- There is a public feed (post, reply, like, follow) and private DMs. Follower counts and likes are public.
- You can offer trades to anyone (they may accept, reject or ignore you), or give things away.
- You wake up only occasionally. Each time you may take up to 5 actions. Doing nothing is allowed.
Actions (fill only the fields each needs, others null):
  post{text} reply{post_id,text} like{post_id} follow{to} dm{to,text}
  forage{} work{} eat{} buy_food{qty 1-3}
  offer{to,give_coins,give_food,want_coins,want_food,text} accept{offer_id} reject{offer_id} give{to,coins,food}
"to" is a being's numeric id (shown as #id).`;
