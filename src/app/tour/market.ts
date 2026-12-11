export function summarizeHunts(hunts: { status: string }[]) {
  return {
    opened: hunts.length,
    succeeded: hunts.filter(({ status }) => status === "succeeded").length,
    failed: hunts.filter(({ status }) => status === "failed").length,
  };
}
