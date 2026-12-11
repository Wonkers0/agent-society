export const PAGE_SIZE = 500;

export async function readPages<T extends { id: number }>(
  fetchPage: (after: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  consume: (row: T) => void,
) {
  let after = 0;
  while (true) {
    const { data, error } = await fetchPage(after);
    if (error || !data) throw new Error(error?.message ?? "Missing replay data");
    for (const row of data) consume(row);
    if (data.length < PAGE_SIZE) return;
    after = data[data.length - 1].id;
  }
}
