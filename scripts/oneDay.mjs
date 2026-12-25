/**
 * For a suite whose world is one day's (a free company a day, today's list, a backup a day): with midnight UTC inside its next
 * `minutes`, it waits for the new day, so no day ends halfway. Call it before the first time is read, and give it more minutes
 * than the suite takes.
 * @param {number} [minutes] @returns {Promise<void>}
 */
export async function oneDay(minutes = 3) {
  const left = 86_400_000 - (Date.now() % 86_400_000);
  if (left > minutes * 60_000) return;
  console.log(`waiting ${Math.ceil(left / 1000)} s for the new day`);
  await new Promise((r) => setTimeout(r, left + 1000));
}
