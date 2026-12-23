/** Where the shared pieces (toasts) tell a step to the recorder (app/post/recorder.ts), which sets it while it is on. Null on every signing and public page: the recorder is never loaded there. */
export const stepHook: { step: ((name: string, data: Record<string, string | boolean>) => void) | null } = { step: null };
