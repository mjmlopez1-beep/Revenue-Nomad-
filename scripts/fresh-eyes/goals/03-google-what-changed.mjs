/** A fresh-eyes goal. The shape of a goal file is described in 01-new-cmo-warm-intro.mjs. */
export default {
  id: "google-what-changed",
  title: "Member who just connected Google, understand what changed",
  goal: "Merlin asked me to connect Google, so I did. Now I want to understand what that changed for me and what to do next.",
  persona: "A fractional CFO on the trial, set up (Finance, US Fintech and SaaS companies). Has met four company CEOs on Google Calendar and saved them as contacts.",
  plan: "trial",
  members: [94, 95],
  setup: (k) => ({ profile: k.profile("Finance", "Fractional CFO", ["Fintech", "SaaS", "Health Care"]), billing: k.trial() }),
  async run(w, { BASE }) {
    await w.go(`${BASE}/`, "I open Merlin.");
    await w.read("I look for where to connect Google.");
    const onHome = await w.click([{ role: "button", name: /^Connect Google/ }, { role: "link", name: /^Connect Google/ }], "Home asks me to connect Google. I press it.", { optional: true, wait: 2000 });
    if (!onHome) {
      await w.nav(/^Warm Paths/, "Connecting accounts sounds like Warm Paths, where my network is.");
      await w.click([{ role: "button", name: /^Connect Google/ }, { role: "link", name: /^Connect Google/ }, { role: "button", name: /^Connect your network$/ }], "I look for Connect Google.");
      await w.click([{ role: "button", name: /^Connect Google/ }, { role: "link", name: /^Connect Google/ }, { role: "button", name: /Google/ }], "I pick Google.", { optional: true, wait: 2500 });
    }
    await w.click([{ role: "button", name: /^(Continue|Continue to Google|Allow|Go to Google|Connect Google)$/i }, { role: "link", name: /^(Continue|Continue to Google|Connect Google)$/i }], "If it explains first, I continue to Google.", { optional: true, wait: 2500 });
    await w.page.waitForURL(/google=|network|\/\?/, { timeout: 8000 }).catch(() => {});
    await w.settle(10_000);
    await w.page.waitForTimeout(3000);
    await w.read("Google said yes and sent me back. What changed?");
    await w.go(`${BASE}/`, "I go back to Home to see if anything is new.");
    await w.read("I read Home again, looking for what Google added.");
    const see = await w.click([{ role: "button", name: /^See your warm paths$/i }, { role: "link", name: /warm paths/i, }], "Home points me at what Google found. I follow it.", { optional: true, wait: 1500 });
    if (!see) await w.nav(/^(Warm Paths|Paths)$/, "Warm paths sound like people I know.");
    await w.read("I read Warm Paths to see who I know now.");
    await w.click([{ role: "button", name: /people you know/i }], "I open the people I know.", { optional: true, wait: 1500 });
    await w.read("I read who I know.");
    await w.finish(true, "the member has looked at every screen a newcomer would; the judge decides whether what changed, and what to do next, was clear");
  },
};
