export function parseClanId(value: string | string[] | undefined) {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return id <= 2_147_483_647 ? id : null;
}

export function includeLinkedClan<T extends { id: number }>(page: T[], linked: T | null) {
  return linked && !page.some((clan) => clan.id === linked.id) ? [linked, ...page] : page;
}
