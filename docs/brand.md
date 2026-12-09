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
- **Marketing is dark, the product is light.** The app stays light whatever the device's setting.
- **Type:** Plus Jakarta Sans for the interface, headings, labels and figures; Young Serif for the
  wordmark only.
- **Contrast (BG15):** body text 4.5:1, large text and interface outlines 3:1. Use only the pairs
  that pass: evergreen on lime, evergreen on paper, ink and moss on paper or bone, bone, mist,
  sage, lime and gold on evergreen.

## Where it lives in the code

One switch, `RN_SKIN` (`lib/skin.ts`): `1` for everyone, `optin` for admins only, unset for the
old look.

- `app/post/ui3/skin.css`: the app's tokens under `:root .ui3.ui3[data-skin="merlin"]` (heavier
  than the dark theme's, so the product stays light), repeated for a sheet that is its own `.ui3`
  box inside the app (the invite sheet, a fractional's card). Its last section brings the older
  pages' pieces into the brand under `html[data-skin="merlin"]`: initials avatars and tiles,
  card tabs, switches, settings, credits, messages.
- `app/globals.css` (`html[data-skin="merlin"]`): the older pages' tokens and buttons, the
  shell's `--ws-*` tokens (the company record) and the Fractions pictures' tones.
- `app/legal/brand.css`: the public pages (legal, data, remove, claim, the 404) and the signing
  pages (`/check`, `/sign`, `/signed`).
- `app/landing/skin/`: the landing page.
- `lib/mailTokens.ts`, `lib/emailArt.ts`: the emails, which always wear the brand. Their signal
  icons are drawn in the brand's illustration tones (`app/ui/fractions/icons.ts` `BRAND_HEX`,
  `scripts/make-email-art.mts`).
- `public/brand/skin/`: the mark, the garden and the painted pieces.

Changes to the look go in the skin layer, so turning the brand on stays a single flag.
`scripts/test-skin.mts`, `scripts/test-bar.mts` and `scripts/test-warmpaths.mts` check it.
