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
| Evergreen | `#0B1D18` | the sidebar, marketing grounds, ink on light |
| Canopy, Hedge | `#10261F`, `#183329` | cards and raised surfaces on evergreen |
| Paper | `#FBF9F4` | the product's ground |
| Bone | `#F3EFE6` | cards on paper, headlines on dark |
| Ink, Moss | `#3C4B43`, `#55655C` | body text, labels on light |
| Sage, Mist | `#93AB9F`, `#B9C7BF` | secondary text and body text on dark |
| Lime | `#C9F24D` | action |
| Gold | `#F2B63A` | discovery |

- **Lime is action.** A primary button (lime fill, evergreen words, one per view), focus rings,
  active navigation, the dot in the logo. On light, links are evergreen and underlined: lime text
  fails contrast on paper.
- **Gold is discovery.** Something Merlin found: the pathway, a warm introduction, a signal or an
  insight. As text on light it is gold ink `#7A540C`; gold itself on paper is decoration only.
- Neither is ever a background, and they never touch. About 3% gold and 2% lime on any surface.
- **Warm paths are gold**, told apart by strength, not by other hues: Connected on Merlin is the
  strongest (solid, the deepest gold), You know them is gold, Their line of sight is the weakest
  (a dashed, hollow gold). "New this week" is a ring and the word "New", never colour alone.
- **States outside the palette** keep quiet tones from the brand's own system: "added" and "done"
  in sage ink `#3F6B5A` (5.1:1 on the evergreen wash), hiring now and a follow-up due today in coral
  `#D0694A` (a mark, with words beside it) and coral ink `#7A3420` for text.
- **Marketing is dark, the product is light.** The app stays light whatever the device's setting.
- **Type:** Plus Jakarta Sans for everything: the interface, headings, labels, figures, codes, keys and
  addresses, with tabular figures (`font-variant-numeric: tabular-nums`) where numbers line up. Young Serif for the
  wordmark only. No mono face anywhere (owner, Dec 11, 2026). The Figma file's BG17 still lists Geist Mono for labels
  and data; the owner's decision replaces it, so labels are Plus Jakarta Sans SemiBold.
- **Buttons and shape (BG22, BG23):** the primary is a lime fill with evergreen words, one a view; a list's repeated
  row action is never lime. The secondary is a bone fill (`#F3EFE6`) with the strong line (`#B9B2A0`,
  Figma `line/strong-on-light`) and evergreen words. Text links on light are evergreen and underlined. Corners: 8 for
  chips and inputs, 12 for buttons, 16 for cards, 20 for panels and sheets, full for pills and avatars. Lines are 1px
  (`#DFD9CA`, `line/on-light`). Cards on light carry no shadow; one soft shadow for a raised panel only.
- **Counts and badges:** gold with evergreen words for a count of what Merlin found (Crystal Ball); coral only for
  hiring now and due today. Never purple, never white words on a dark gold.
- **No purples or blues.** Neither is in the palette or the illustration tones. The Fractions pictures' violets take
  the night and stone tones under the brand.
- **Contrast (BG15):** body text 4.5:1, large text and interface outlines 3:1. Use only the pairs
  that pass: evergreen on lime, evergreen on paper, ink and moss on paper or bone, bone, mist,
  sage, lime and gold on evergreen.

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
Coral `#D0694A` and coral ink `#7A3420` (above) are the only other state colours.

## Where it lives in the code

One switch, `RN_SKIN` (`lib/skin.ts`): `1` for everyone, `optin` for admins only, unset for the
old look.

- `app/post/ui3/skin.css`: the app's tokens under `:root .ui3.ui3[data-skin="merlin"]` (heavier
  than the dark theme's, so the product stays light), repeated for a sheet that is its own `.ui3`
  box inside the app (the invite sheet, a fractional's card). Its last section brings the older
  pages' pieces into the brand under `html[data-skin="merlin"]`: the shell's `--ws-*` tokens (the
  company record), initials avatars and tiles,
  card tabs, switches, settings, credits, messages.
- `app/post/ui3/skin-legacy.css`: generated by `scripts/make-skin-legacy.mts`. Older stylesheets
  write some old colours as literals (`#0b6b45`, `#ff5a1f`, the grey-green lines and inks), which no
  token reaches; this file restates each such declaration in the brand's colour under
  `html[data-skin="merlin"]` (purples, blues, teals and off-palette greys included: see `LEGACY_MAP`). Run the script
  after changing a stylesheet; `scripts/test-skin.mts`
  fails while it is out of date.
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
