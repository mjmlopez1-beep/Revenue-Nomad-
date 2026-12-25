/** A fresh-eyes goal. The shape of a goal file is described in 01-new-cmo-warm-intro.mjs. */
export default {
  id: "invite-friend",
  title: "Invite a fractional friend",
  goal: "A friend of mine is a fractional CFO. I want to invite her to Merlin.",
  persona: "A fractional VP Sales on Pro for a month. Uses Merlin weekly for target companies. Has never invited anyone.",
  plan: "Pro",
  members: [96, 97],
  setup: (k, n) => ({ profile: k.profile("Sales", "Fractional VP Sales", ["SaaS", "IT Services"]), billing: k.pro(n) }),
  async run(w, { BASE, device }) {
    await w.go(`${BASE}/`, "I open Merlin.");
    await w.read("I look for a way to invite someone.");
    const found = await w.click([{ role: "button", name: /^Invite/i }, { role: "link", name: /^Invite/i }], "I press the first thing that says Invite.", { optional: true, wait: 2000 });
    if (!found) {
      await w.nav(/^(Fractionals|Community)$/, "No invite in sight. Other fractionals live under Fractionals, I guess.");
      await w.click([{ role: "button", name: /Invite/i }, { role: "link", name: /Invite/i }], "I look for Invite there.");
    }
    await w.read("I read what the invite asks for.");
    await w.fill([{ label: /email/i }, { placeholder: /email/i }, { role: "textbox", name: /email/i }], `fresh.friend.${device}@example.com`, "I type my friend's email.", { optional: true });
    await w.fill([{ label: /name/i }, { placeholder: /name/i }], "Dana Friendqa", "It asks her name.", { optional: true });
    await w.click([{ role: "button", name: /^(Send invite|Send|Invite|Copy (invite )?link|Copy)/i }], "I send it.");
    const done = await w.told(/\bsent\b|invited|copied|on its way/i);
    await w.read("I check that it went.");
    await w.finish(done, done ? "the screen says the invite went (or its link was copied)" : "nothing on screen says the invite went");
  },
};
