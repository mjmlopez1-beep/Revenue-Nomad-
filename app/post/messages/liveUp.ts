/** Whether the line to Merlin (live.ts) is open now, so the slow check (data.ts) can be slower. */
let up = false;
export const liveUp = () => up;
export const setLiveUp = (v: boolean) => void (up = v);
