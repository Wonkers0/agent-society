import { getCache } from "@vercel/functions";

const KEY = "agent-society:news-edition:v1";
const REFRESH_MS = 300_000;

export function createEditionLoader<Edition extends { at: string }>(
  generate: () => Promise<Edition>,
  after: (task: () => Promise<void>) => void,
  cache: Pick<ReturnType<typeof getCache>, "get" | "set"> = getCache(),
) {
  let pending: Promise<void> | undefined;

  return async function loadEdition() {
    const cached = await cache.get(KEY).catch(() => null) as Edition | null;
    if (!cached || Date.now() - Date.parse(cached.at) >= REFRESH_MS) {
      after(async () => {
        pending ??= generate().then((next) => cache.set(KEY, next)).finally(() => { pending = undefined; });
        await pending;
      });
    }
    return cached;
  };
}
