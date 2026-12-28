/**
 * Clients from an SOW, or from Claude or ChatGPT (RN_MONEY_SOW=1, on top of Money: RN_MONEY=1 and RN_PIPE2=1). Off: no page,
 * answer, connector tool or line of the Privacy Policy says a word about it. No other import, so a page can ask cheaply.
 */
export const moneySowOn = (): boolean => process.env.RN_PIPE2 === "1" && process.env.RN_MONEY === "1" && process.env.RN_MONEY_SOW === "1";
