/** A fresh-eyes goal. The shape of a goal file is described in 01-new-cmo-warm-intro.mjs. */
export default {
  id: "trial-decider-email",
  title: "Trial member, find the email of the person who decides at a target",
  goal: "I'm on my free trial. Pick a company I'd like as a client and get the email address of the person there who decides on hiring someone like me.",
  persona: "A fractional CMO, two days into the trial. Set-up done (Marketing, US companies in E-Commerce and Health Care). Has not used Merlin since.",
  plan: "trial",
  members: [92, 93],
  setup: (k) => ({ profile: k.profile("Marketing", "Fractional CMO", ["E-Commerce", "Health Care", "SaaS"]), billing: k.trial() }),
  async run(w, { BASE }) {
    await w.go(`${BASE}/`, "I open Merlin.");
    await w.read("I look for where my target companies are.");
    await w.nav(/^(Target Companies|Targets)$/, "I want a company to target, and this says Target Companies.");
    await w.read("I look over the list for a company I like.");
    // Open the first company the list offers: its name, or its Open button.
    const opened = await w.click([{ role: "button", name: /^Open .+ free$/ }, { role: "button", name: /^Open( company)?/ }], "The top one looks good. I open it.", { optional: true });
    await w.click([{ css: "main [data-opened='1'] a[href^='?c=']" }, { css: "main a[href^='?c=']" }], opened ? "Now I go into that company." : "I press the company's name.");
    await w.read("I look for who decides here.");
    // Press whatever gets the decider's email, a few times (the decider, then their email, then any confirm).
    const toward = [
      { role: "button", name: /^(Find their email|Find email|Get (their )?email|Show (their )?email|See (their )?email|Unlock (their )?email|Email ·|Get it)/i },
      { role: "button", name: /Hiring for the seat|Decision maker|who decides|Name and title|\bCEO\b/i },
      { role: "button", name: /^(Open|Unlock|Spend|Yes|Confirm|Show)( |$|·)/i },
      { role: "tab", name: /^People/i },
    ];
    for (let i = 0; i < 6 && !(await w.sees(/@qaco\d+\.example/)); i++) {
      const went = await w.click(toward, i === 0 ? "I want the person who decides, and their email." : "I press what gets me closer to that email.", { optional: true, wait: 3000, fresh: true });
      if (!went) break;
    }
    const done = await w.sees(/@qaco\d+\.example/);
    await w.finish(done, done ? "the decider's email address is on screen" : "no email address for the decider on screen");
  },
};
