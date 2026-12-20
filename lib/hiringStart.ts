// Per-process scheduling only. No session data, query results or permission
// decisions are shared. Keep the existing table queue as the hard CPU limit.
export const laneEnabled = () => process.env.RN_HIRING_LANE !== "off";

let screens = 0;
const idle = new Set<() => void>();

// A short burst of first reads has priority over automatic full downloads.
// Bound both the number of deferred jobs and their delay. Sustained traffic
// must never starve a snapshot or suppress a member's visit.
export function afterScreens(): Promise<void> {
  if (!screens || idle.size >= 64) return Promise.resolve();
  return new Promise(resolve => {
    const finish = () => {
      idle.delete(finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, 1500);
    idle.add(finish);
  });
}

export async function firstRead<T>(read: () => Promise<T>): Promise<T> {
  screens++;
  try {
    return await read();
  } finally {
    if (--screens === 0) for (const finish of idle) finish();
  }
}
