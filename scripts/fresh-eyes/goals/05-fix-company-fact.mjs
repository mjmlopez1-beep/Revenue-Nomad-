/** A fresh-eyes goal. The shape of a goal file is described in 01-new-cmo-warm-intro.mjs. */
export default {
  id: "fix-company-fact",
  title: "Fix a wrong company fact",
  goal: "A past client of mine (named in goalDetail) shows the wrong headquarters in Merlin. I want to fix it to the right city.",
  // A company each device, so the phone's member finds the fact as the desktop member found it (no fix waiting yet).
  detail: (device, SEED) => {
    const c = SEED.companies[device === "iphone" ? 3 : 0].fields;
    return `The company is ${c.name}. Merlin says its headquarters is ${c.hq}; it is really Boston, MA.`;
  },
  persona: "A fractional Head of RevOps on Pro. Knows the company well (a past client). Has never edited anything in Merlin.",
  plan: "Pro",
  members: [98, 99],
  setup: (k, n) => ({ profile: k.profile("RevOps", "Fractional Head of RevOps", ["SaaS", "Data & Analytics"]), billing: k.pro(n) }),
  async run(w, { BASE, SEED, esc, device }) {
    const { name: co, hq } = SEED.companies[device === "iphone" ? 3 : 0].fields; // made-up: "Quill Analytics Qaco0", "Copperleaf Logistics Qaco3"
    await w.go(`${BASE}/`, "I open Merlin.");
    await w.read("I look for a way to find the company.");
    const hasSearch = await w.find([{ role: "combobox", name: /Search/i }, { role: "searchbox" }, { placeholder: /Search/i }]);
    if (!hasSearch) await w.click([{ role: "button", name: /^Search/i }, { role: "link", name: /^(Search|Find)$/i }], "I look for search.");
    await w.fill([{ role: "combobox", name: /Search/i }, { role: "searchbox" }, { placeholder: /Search/i }], co, "I type the company's name.");
    await w.click([{ role: "option", name: new RegExp(`^(?!Add ).*${esc(co)}`) }, { role: "link", name: new RegExp(esc(co)) }, { role: "option", name: new RegExp(esc(co)) }], "I pick it from what comes up.", { patient: 4000 });
    await w.read(`I look for the headquarters on the company's page. It says ${hq}. That's wrong.`);
    const hqFix = [
      { role: "button", name: /^(Not right\?|Fix it|Fix|Edit|Suggest a fix|Wrong)$/i },
      { role: "button", name: /^(HQ|Headquarters)\b.*(fix|report|edit)/i },
      { css: "main [data-cell$='.hq']" },
      { text: new RegExp(`^${esc(hq)}$`) },
    ];
    let open = await w.click(hqFix, "I press the headquarters, or anything that lets me fix it.", { optional: true, wait: 2000 });
    if (!open) {
      await w.click([{ role: "tab", name: /^(Full record|Details|About|Facts)$/i }], "The headquarters line isn't something I can press here. I look for the full details.");
      await w.read("I find the headquarters line.");
      open = await w.click(hqFix, "I press the headquarters, or anything that lets me fix it.");
    }
    await w.read("I read what it offers.");
    await w.click([{ role: "menuitem", name: /fix|wrong|edit|change|report/i }, { role: "button", name: /^(Fix it|Fix|It's wrong|Wrong|Edit|Change|Report)/i }, { role: "option", name: /fix|wrong|edit/i }], "I want to say it's wrong and give the right one.", { optional: true, wait: 2500 });
    await w.fill([{ role: "textbox", name: /HQ|headquarters|right|correct|new|value|city|where/i }, { role: "combobox", name: /HQ|headquarters|right|correct|new|value|city|where/i }, { css: "[role=dialog] input[type=text]:visible, [role=menu] input:visible, main input[type=text]:focus" }], "Boston, MA", "I type the right headquarters.");
    await w.click([{ role: "button", name: /^(Save|Send|Submit|Suggest|Update|Confirm)/i }, { role: "button", name: /^(Fix it|Done)$/i }], "I save it.");
    const done = (await w.told(/saved|thanks|waiting|agree|fix/i)) || (await w.sees(/\bBoston\b/));
    await w.read("I check that it took.");
    await w.finish(done, done ? "the screen acknowledges the fix" : "nothing on screen acknowledges the fix");
  },
};
