// Shared UTC day and hour key helpers used across analytics modules.
export const DAY_MS = 86400000;
export const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);
export const hourKey = (ms) => new Date(ms).toISOString().slice(0, 13);
export const utcToday = (now) => Date.parse(`${dayKey(now)}T00:00:00Z`);
