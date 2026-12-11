export type Message = { content: string; created_at: string };

export function lastWords(chirp?: Message, dm?: Message) {
  if (dm && (!chirp || dm.created_at > chirp.created_at)) return { kind: "dm", content: dm.content } as const;
  return chirp ? { kind: "chirp", content: chirp.content } as const : null;
}
