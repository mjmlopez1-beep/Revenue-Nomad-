# Merlin brand: "A Familiar Way In"

The brand source is the Figma file **Merlin: A Familiar Way In** (Brand Guidelines V1.0):
https://www.figma.com/design/iIavSV6xNUvkdtpPzOw96L

When the code and this page disagree with the file, the file wins. The page "Brand Guidelines"
holds the rules (BG13 core palette, BG14 accent rule, BG15 contrast pairs, BG16 illustration tones,
BG17-18 type, BG22-24 layout, components and the two themes, BG25 motion, BG26 website, BG28 the
checklist). Colour variables live in the file too: bind to a token, never type a new hex.

## The palette in a few lines

| Name | Hex | Use |
| --- | --- | --- |
| Evergreen | `#0B1D18` | the sidebar, marketing grounds, headings and ink on light |
| Canopy, Hedge | `#10261F`, `#183329` | cards and raised surfaces on evergreen; Hedge is the sidebar's active item |
| Paper | `#FBF9F4` | the product's page ground |
| Sage, Mist | `#93AB9F`, `#B9C7BF` | secondary text and body text on dark |
| Lime | `#C9F24D` | action: the one primary button a view |
| Gold | `#F2B63A` | discovery; gold words are gold ink `#7A540C` on the gold wash `#FDF3DC` |

### Cool neutrals and states (owner, Dec 11, 2026: the brand refresh)

The beige and bone neutrals are retired ("over the beige"). Cards and tables are white on the paper ground, with cool
grey lines. Figma: "Brand refresh proposal", frames 14:2 and 15:2. Contrast is on white unless noted; every text pair
passes 4.5:1 and every control outline 3:1.

| Token | Hex | Use | Contrast |
| --- | --- | --- | --- |
| `neutral/0` `--m-panel` | `#FFFFFF` | cards and tables | |
| `neutral/50` `--m-bg-2` | `#F5F7F6` | table headers, row hover | |
| `neutral/100` `--m-quiet` | `#ECEFED` | the secondary button, a quiet fill | Evergreen on it 15.1:1 |
| `neutral/200` `--m-line` | `#DDE2DF` | dividers and card lines | decorative |
| `neutral/400` `--m-line-2` | `#86938D` | control outlines (inputs, checks) | 3.2:1 (3.0:1 on paper) |
| `neutral/600` `--m-muted` | `#5B6A64` | secondary text, the quietest text | 5.7:1 (4.9:1 on `#ECEFED`) |
| `neutral/800` `--m-ink-2` | `#26352F` | body text | 12.9:1 |
| Tide `--m-tide` | `#1D6A7A` | links and info only, never a button fill | 6.2:1; 5.3:1 on its wash |
| Tide wash `--m-tide-wash` | `#E3F0F2` | an info chip's ground | |
| Success `--m-ok` on `--m-ok-wash` | `#1F6B45` on `#E5F2EA` | done, confirmed, on file | 5.6:1 |
| Warning `--m-warn` on `--m-warn-wash` | `#8A4B00` on `#FCF1DC` | needs a look, ending soon, due today, low credits | 6.1:1 |
| Danger `--m-danger` on `--m-danger-wash` | `#B3261E` on `#FCEBE9` | errors, remove | 5.7:1 |

- A state colour always comes with a word ("Ending soon", "Done", "Didn't save"), never colour alone.
- **Coral is retired.** "Hiring now" is a gold discovery chip: gold ink on the gold wash. Due today is a warning.
- **The secondary button** is a flat `#ECEFED` fill with Evergreen words: no beige, no outline. A row action in a list
  is always secondary, never lime. A selected filter is an Evergreen fill with a lime tick.

- **Lime is action.** A primary button (lime fill, evergreen words, one per view), focus rings,
  active navigation, the dot in the logo. On light, links are Tide (`#1D6A7A`): lime text fails contrast on paper.
- **Gold is discovery.** Something Merlin found: the pathway, a warm introduction, a signal or an
  insight. As text on light it is gold ink `#7A540C`; gold itself on paper is decoration only.
- Neither is ever a background, and they never touch. About 3% gold and 2% lime on any surface.
- **Warm paths are gold**, told apart by strength, not by other hues: Connected on Merlin is the
  strongest (solid, the deepest gold), You know them is gold, Their line of sight is the weakest
  (a dashed, hollow gold). "New this week" is a ring and the word "New", never colour alone.
- The selected or strongest path on a map is a solid green line (owner, Dec 13, 2026); other paths stay dashed gold. Its Best path pill is the same green with white words, so it pops.
- **States** have their own three colours (the table above): success, warning and danger, each on its wash and always
  with a word. Hiring now is discovery, so it is gold. Coral is retired.
- **Marketing is dark, the product is light.** The app stays light whatever the device's setting.
- **Type:** Plus Jakarta Sans for everything: the interface, headings, labels, figures, codes, keys and
  addresses, with tabular figures (`font-variant-numeric: tabular-nums`) where numbers line up. Young Serif for the
  wordmark only. No mono face anywhere (owner, Dec 11, 2026). The Figma file's BG17 still lists Geist Mono for labels
  and data; the owner's decision replaces it, so labels are Plus Jakarta Sans SemiBold.
- **Buttons and shape (BG22, BG23):** the primary is a lime fill with evergreen words, one a view; a list's repeated
  row action is never lime. The secondary is a flat `#ECEFED` fill with evergreen words, no outline. Text links on
  light are Tide. Corners: 8 for chips and inputs, 12 for buttons, 16 for cards, 20 for panels and sheets, full for
  pills and avatars. Lines are 1px `#DDE2DF`. Cards on light are white and carry no shadow; one soft shadow for a raised
  panel only.
- **Counts and badges:** gold with evergreen words for a count of what Merlin found (Crystal Ball). Never purple, never
  white words on a dark gold.
- **One violet, for one job.** Violet `#7C3AED` with white words marks the small "Coming soon" and "Beta" tags in
  the menu (owner, Dec 16, 2026). It appears nowhere else: no button, card, page or picture.
- **No other purples, and one blue-green only.** Tide (`#1D6A7A`) is the one blue-green, approved by the owner on
  Dec 11, 2026 for links and info only; it never fills a button. No other blue and no other purple is in the palette. The
  Fractions pictures' violets take the night and stone tones under the brand.
- **Contrast (BG15):** body text 4.5:1, large text and interface outlines 3:1. Use only the pairs
  that pass: evergreen on lime, evergreen on paper, white or `#ECEFED`, body text `#26352F` and secondary text
  `#5B6A64` on white, paper or `#F5F7F6`, Tide on white or its wash, each state on its wash, and mist, sage, lime and
  gold on evergreen.

## Supporting tokens (owner, Dec 11, 2026)

The owner allowed a few more colours so the product is not reliant on lime alone. Lime stays the one primary
button a view, and gold stays discovery. Each token has one job and comes from the brand's own illustration
tones (BG16: daylight garden, door light, stone). They live in `app/post/ui3/skin.css` (`--m-*`, on the app's root
and on `html[data-skin="merlin"]`). Contrast is on paper `#FBF9F4` unless noted.

| Token | Hex | Job | Contrast |
| --- | --- | --- | --- |
| `--m-garden` | `#24503A` | Selected and progress: a chosen chip, filter or pipeline stage, a filled bar, a done mark | 8.7:1; paper words on it 8.7:1 |
| `--m-leaf` | `#4E7F3F` | Earned and positive marks: a dot, a chart bar, a tick | 4.5:1 (a mark needs 3:1) |
| `--m-leaf-wash` | `#EAEEDB` | The ground of an earned chip ("+1 credit", "New") and the green signal chips | garden words 7.8:1 |
| `--m-sand-wash` | `#F2E8CE` | The ground of a warm neutral chip: a signal kind that is neither found (gold) nor earned (green) | |
| `--m-sand-ink` | `#4B5A33` | Words and dot on the sand wash | 6.1:1 on the wash |
| `--m-stone` | `#5E7A6E` | Quiet data: a chart's other series, a cool chip's dot, an early pipeline stage | 4.4:1 (marks only) |

The earn buttons' wash and coin (`--earn`) take the garden's light green `#8DB04B` (evergreen words 6.8:1).
The state colours are success, warning and danger (above); coral is retired.

## Where it lives in the code

The brand is the only look: there is no switch (`RN_SKIN` is retired, and nothing reads it).
`app/layout.tsx` sets `data-skin="merlin"` and `data-brand="merlin"` on `<html>` for every page,
and `middleware.ts` takes the old switch's `rn_skin` cookie off any browser that still has it.

- `app/post/ui3/ui3.css`: the app's tokens are the brand's own values (paper, evergreen, lime,
  gold for discovery, Plus Jakarta Sans, radii 8/12/16/20). There is no dark theme.
- `app/post/ui3/skin.css`: the app's brand rules under `:root .ui3.ui3[data-skin="merlin"]`,
  repeated for a sheet that is its own `.ui3` box inside the app (the invite sheet, a fractional's
  card). Its last section brings the older pages' pieces into the brand under
  `html[data-skin="merlin"]`: the shell's `--ws-*` tokens (the company record), initials avatars
  and tiles, card tabs, switches, settings, credits, messages.
- The older stylesheets write the brand's colours themselves (the old greens, oranges, purples,
  blues and grey-green lines were replaced in place); `scripts/test-skin.mts` fails if an old
  palette colour comes back.
- `app/globals.css` (`html[data-skin="merlin"]`): the older pages' tokens and buttons and the
  Fractions pictures' tones.
- `app/legal/brand.css`: the public pages (legal, data, remove, claim, the 404) and the signing
  pages (`/check`, `/sign`, `/signed`).
- `app/landing/skin/`: the landing page.
- `lib/mailTokens.ts`, `lib/emailArt.ts`: the emails, which always wear the brand. Their signal
  icons are drawn in the brand's illustration tones (`app/ui/fractions/icons.ts` `BRAND_HEX`,
  `scripts/make-email-art.mts`).
- `public/brand/skin/`: the mark, the garden and the painted pieces.

Changes to the look go in the skin layer, so turning the brand on stays a single flag.
`scripts/test-skin.mts`, `scripts/test-bar.mts` and `scripts/test-warmpaths.mts` check it.
