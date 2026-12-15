export function parseLeaderboardPeriod(searchParams) {
  if (!searchParams || typeof searchParams.getAll !== "function") {
    throw new TypeError("searchParams must provide getAll()");
  }
  const values = searchParams.getAll("period");
  if (values.length === 0) return "weekly";
  if (values.length !== 1) return null;
  return values[0] === "weekly" || values[0] === "all-time" ? values[0] : null;
}
