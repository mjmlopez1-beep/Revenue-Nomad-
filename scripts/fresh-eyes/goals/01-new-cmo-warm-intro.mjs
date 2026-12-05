/**
 * A fresh-eyes goal (scripts/fresh-eyes.mjs, docs/fresh-eyes.md). Each goal file exports:
 *   id, title         the goal's folder name and one line
 *   goal              what the member wants, in their own words (the judge reads this, never the code)
 *   persona           who they are and what they know (nothing about Merlin)
 *   plan              the plan they are on, as a member would say it
 *   members           [desktop, iPhone] made-up seed member indices, or none for a cold sign-up
 *   cold              true: start signed out (the seeded member is only a fallback)
 *   setup(kit, n)     their starting state for --state: { profile, billing } (kit.trial(), kit.pro(n), kit.profile())
 *   run(w, ctx)       the walk. w.click / w.fill / w.nav / w.read / w.go / w.finish, each with a reason in the
 *                     member's words. Candidates are what a newcomer would look for, most obvious first; a
 *                     fallback found means the obvious one wasn't there, and the capture says so.
 */
export default {
  id: "new-cmo-warm-intro",
  title: "New fractional CMO, get one warm intro",
  goal: "I'm a fractional CMO and I just heard about Merlin. I want one warm introduction to a company that could hire me.",
  persona: "A fractional CMO with two past clients. Has never seen Merlin. Signs up from the homepage.",
  plan: "new sign-up",
  members: [90, 91],
  cold: true,
  setup: () => ({ seen: false }),
  async run(w, { BASE, mails, until, device }) {
    const email = `fresh.cmo.${device}.${Date.now().toString(36)}@example.com`;
    await w.go(`${BASE}/`, "I heard about Merlin and type in its address.");
    await w.fill([{ label: /email/i }, { placeholder: /email/i }, { role: "textbox", name: /email/i }], email, "I want to try it, so I give my email where it asks.");
    await w.click([{ role: "button", name: /^(Join|Get started|Start|Try)/i }, { css: "form button[type=submit]" }], "I press the button next to my email to join.");
    await w.fill([{ label: /first and last|your name|name/i }, { placeholder: /name/i }], device === "iphone" ? "Quinn Coldbrook" : "Wren Coldwater", "It asks my name, so I type it.", { optional: true });
    await w.click([{ role: "button", name: /Email me|Send( me)? (my )?link|Continue|Join/i }], "I press the button to get in.", { optional: true });
    await w.read("I wait for something to tell me what happens next.");
    const mail = await until(() => mails.find((m) => JSON.stringify(m.to).includes(email)), 12_000);
    const link = mail && /https?:\/\/[^\s"]+\?k=[A-Za-z0-9_-]+/.exec(mail.text ?? mail.html ?? "")?.[0];
    if (link) await w.go(link.replace(/^https?:\/\/[^/]+/, BASE), `I open the email "${mail.subject}" and press its link.`);
    else {
      await w.useSeededMember("the join email did not arrive on this server (no fake email set up)");
      await w.go(`${BASE}/`, "I come back to Merlin signed in.");
    }
    // Set-up: answer what it asks, the simplest way it offers.
    await w.click([{ role: "button", name: /^(Answer the questions myself|Add your best fractional clients|Get started|Start|Let's go)/i }], "Set-up wants something from me. I take the plainest way to answer it myself.", { optional: true });
    await w.click([{ role: "radio", name: /^Marketing$/ }, { role: "button", name: /^Marketing$/ }, { role: "checkbox", name: /^Marketing$/ }], "I'm a CMO, so I pick Marketing.", { optional: true });
    await w.fill([{ role: "combobox", name: /Company 1|company/i }, { label: /company/i }], "Brightwave Studio", "It asks for a past client. I type one.", { optional: true, enter: true });
    await w.click([{ role: "radio", name: /^United States$/ }, { role: "button", name: /^United States$/ }, { role: "checkbox", name: /^United States$/ }], "My clients are in the United States.", { optional: true });
    for (let i = 0; i < 4; i++) {
      const more = await w.click([{ role: "button", name: /^(Show me my matches|Next|Continue|Looks right|Save|Done|Finish|Take me to Merlin)$/i }], "I press the button that moves me forward.", { optional: true, wait: 2500 });
      if (!more) break;
    }
    await w.read("I'm in. I look for anything about introductions or people who could introduce me.");
    // The goal: a warm introduction. Look for the words a newcomer would.
    const direct = await w.click([{ role: "button", name: /intro/i }, { role: "link", name: /intro/i }], "Anything that says intro is what I came for.", { optional: true, wait: 1500 });
    if (!direct) await w.nav(/^(Warm Paths|Paths|Warm paths)$/, "Warm Paths sounds like warm introductions.");
    await w.read("I read what Warm Paths shows me.");
    // Press whatever moves closer to an introduction, a few times, until a note to send is open.
    const toward = [
      { role: "button", name: /^(Request an intro|Ask for an intro|Get an intro|Ask .+ for an intro|Draft a note|Draft the note|Draft an intro|Write to .+|Start with a direct note|Discuss opportunity)/i },
      { role: "button", name: /^See what opens it$/i },
      { role: "button", name: /^Open (it|company|all \d+)? ?(free|·)/i },
      { role: "button", name: /^Open .+ free$/i },
      { role: "button", name: /^Open ·/i },
      { role: "tab", name: /^Ways in/i },
      { role: "button", name: /^See (the |your )?way in/i },
    ];
    for (let i = 0; i < 8 && !(await w.draftOpen()); i++) {
      const went = await w.click(toward, i === 0 ? "I pick the first way in it offers." : "I press what moves me closer to the introduction.", { optional: true, wait: 3000, fresh: true });
      if (!went) break;
    }
    const done = await w.draftOpen();
    await w.finish(done, done ? "an introduction note is drafted and on screen (nothing sent)" : "no introduction note was reached");
  },
};
