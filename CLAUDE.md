# Merlin

## Product principles (owner decisions, Dec 3, 2026)

### Every interaction is easy, simple, foolproof and beautiful
Before shipping any screen, ask four questions. Is it easy? Is it simple? Is it foolproof? Is it beautiful?

- Big blocks, big words and obvious taps. A ten-year-old should know what to do next.
- Every line says something. Cut vague helper text and subtext that explains nothing.
- Name the exact thing you want. Say "Your LinkedIn profile link", not "a public profile". Say "Your resume (PDF)", not "a PDF".
- Inputs guide the format so nobody has to guess.
  - A company field accepts a name or a website, in any form.
  - It suggests as you type. "sale" shows Salesforce, salesforce.com.
  - "www.salesforce.com" resolves to the same company.
- Never refuse a reasonable entry.
  - When a member tells us something about their own work, we take it.
  - A company a member says they worked with is added to Merlin, whether or not it was on file.
- Show every choice that exists. A function picker lists every function on the platform, with a button for each. Never show a short sample.
- Explain a limit at the moment it applies, for example "Pick up to 3". Never let a control silently stop working.
- Every card is short (owner, Dec 6, 2026). The `short-cards` suite checks this.
  - A color tab label, then one headline that states the fact.
  - At most 1 supporting line, of 12 words or fewer, and only when it adds something new.
  - Then the buttons, each labeled in 2 to 4 words.
  - Anything more goes behind a small "How this works" disclosure (`app/post/HowThis.tsx`).
  - Never say the same sentence twice on one screen.
  - No "What this page is for" banners.
  - Same padding and headline sizes on every card, buttons aligned, headlines balanced, phone first.
- Name a tool, show its real logo (owner, Dec 19, 2026). Every Claude, ChatGPT, Google, LinkedIn, Slack or other tool Merlin names shows that company's real logo or favicon, from its own site (public/brands, app/ui/BrandLogo.tsx).

### Activation is designed, not left to chance
Getting a member to the moment Merlin becomes part of their workflow will not happen organically. It is a deliberate psychological, behavioral and emotional journey that we curate on purpose.

The journey walks each new member, in order, through the actions that make the product indispensable. It keeps coming back until they have done them. Each step shows the payoff before it asks for the work. The target is the aha moment, then the upgrade, because the member is hooked and can't go back to the old way.

The core actions, in the order the journey asks for them:
1. Open warm paths. Connect Google and upload LinkedIn connections, and see how many more warm paths appear into companies that fit, with their signals.
2. Invite another fractional to Merlin, from the network they just connected.
3. Pick companies that fit and move them into the first stage of the pipeline. The member explores a company they have a warm path into, moves it in and sees how the pipeline works.
4. Spend a Merlin credit to unlock a data point they want: the decision maker's email.
5. Draft outreach to a target. That can be a fractional staffed at a client they want to get into, or a direct contact.
6. Enrich and email a contact through the connected tools: the note goes to the decision maker.
7. Enrich a record. Add a fact, earn a credit, and understand the exchange. Last for now.

The home page is not the end of onboarding. It is where the journey continues.

### Automate it, or don't ask for it (owner, Dec 15, 2026)
Members come to Merlin to hunt. They want to find the companies that fit them, the people who decide there, a warm way in, and fractionals like them to know. Much of what follows happens off Merlin, over email and Zoom. Some members will use Pipeline and many won't, and that is fine.

- Never build a feature that only works if the member keeps typing in records. Manual logging turns into clutter and admin work.
  - Examples: revenue, did they win, was the intro made, did they reply.
- Fill those facts in automatically from connected tools (Gmail headers, calendar, and later others). Push the limits of what Google and other systems allow.
- Read email to automate, keep only the conclusions (owner, Dec 15, 2026).
  - Once Google approves full Gmail reading, Merlin may read a member's emails to fill facts in.
    - Examples: what a reply means, a meeting agreed, a proposal sent or signed, signed terms, an intro made.
  - Merlin keeps the conclusion, never the email text.
    - Example: "Replied: wants a call" or "Won, $8k a month from Jan 6".
  - No person reads a member's email.
  - Email is never used for ads or to train models.
  - Nothing from a member's inbox reaches the exchange or another member without that member's tap.
  - Until Google approves and the privacy policy says so, Merlin reads headers only.
- When a fact can't be filled in automatically, don't nag for it and don't show a number built from it.
- Merlin always does its best with what it has. Work down from the richest data to the plainest, and never refuse.
  - Outreach is the example. Draft from a matching past seat or case study first. Then from the role and the hiring signal. Then from the plainest facts on file.

### Copy
- No em dashes.
- Name the subject. A headline or line never opens with a bare "It" or "This" when the thing is not named in that same line. Say "Acme is hiring now", not "It needs your expertise now". A locked company reads "This company".
- No AI or tool words in member-facing text outside the surfaces where a member connects or uses their own tool. The `copy` suite checks this.
- Set-up's "Build your ideal client" is one of those surfaces. It asks the member to connect Claude or ChatGPT, which drafts their ideal client and preferences from what it knows about their work (`set_up_my_merlin`). Name the app ("Claude or ChatGPT"), never "AI". It is a draft only. The member checks every part before anything is saved.
