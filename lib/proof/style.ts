/**
 * The look of the public pages, as one style sheet that holds inside any website's own (lib/proof/html.ts puts it in the page).
 * Every rule sits under .mpf.mpf.mpf, everything in it starts from the browser's own styles, and every size follows the width the page
 * is given (container units, `--c` is a hundredth of it), so a narrow column of somebody's theme gets the phone's layout. Pure.
 */
import type { Letters } from "./types";

export const FONTS: Record<Letters, { family: string; file: string; weight: number; track: string; range: string }> = {
  modern: { family: "Mpf Schibsted", file: "schibsted.woff2", weight: 680, track: "-.042em", range: "400 900" },
  classic: { family: "Mpf Fraunces", file: "fraunces.woff2", weight: 480, track: "-.028em", range: "100 900" },
  bold: { family: "Mpf Archivo", file: "archivo.woff2", weight: 780, track: "-.045em", range: "100 900" },
};
/** `src`: where a font is loaded from, or its data link on a member's own website. */
export const fontFaces = (letters: Letters, src: (file: string) => string, body: boolean): string =>
  [...new Set<Letters>(body ? [letters, "modern"] : [letters])].map((l) => `@font-face{font-family:"${FONTS[l].family}";src:url("${src(FONTS[l].file)}") format("woff2");font-weight:${FONTS[l].range};font-display:swap}`).join("");

const RULES = `
.in{--c:min(1cqw,16px);--p:max(20px,calc(4.45*var(--c)));font-family:var(--bf);font-size:clamp(17px,calc(1.39*var(--c)),20px);line-height:1.55;font-weight:400;color:var(--ink);background:#fff;text-align:left;letter-spacing:normal;overflow:hidden;-webkit-font-smoothing:antialiased}
.h{font-family:var(--hf);font-weight:var(--hw);letter-spacing:var(--ht);line-height:1.04;text-wrap:balance;overflow-wrap:break-word;color:inherit}
.bar{padding:18px var(--p);display:flex;align-items:center;gap:30px;min-height:86px;font-size:17px;color:var(--mc)}
.co{display:flex;gap:12px;align-items:center;font-weight:700;font-size:22px;line-height:1.15;letter-spacing:-.02em;color:inherit;text-decoration:none;margin-right:auto;min-width:0}
.co img{display:block;height:38px;width:auto;max-width:200px;object-fit:contain;flex:none}.co .fc{width:46px;height:46px;font-size:16px}
.nl{color:var(--mc);text-decoration:none;font-weight:550;white-space:nowrap}
.bt{display:inline-block;background:var(--mc);color:var(--mo);border-radius:10px;padding:13px 24px;font-weight:650;font-size:17px;line-height:1.35;text-decoration:none;text-align:center}
.bt:focus-visible,.nl:focus-visible,.co:focus-visible,.fl:focus-visible{outline:3px solid var(--mc);outline-offset:3px}
.top{padding:calc(3.6*var(--c)) var(--p) calc(4.2*var(--c));display:grid;grid-template-columns:minmax(0,1fr) auto;gap:calc(5*var(--c));align-items:end}
.cl{display:flex;gap:12px;align-items:center;font-weight:650;font-size:21px;line-height:1.2;margin-bottom:24px}.cl img{display:block;height:32px;width:auto;max-width:120px;object-fit:contain}
.h1{font-size:clamp(38px,calc(5.83*var(--c)),94px);line-height:1;max-width:11em}.h1.lg{font-size:clamp(34px,calc(4.5*var(--c)),72px);max-width:14em}
.per{display:flex;gap:14px;align-items:center;font-size:18px;line-height:1.35;max-width:300px}.per b{display:block;font-weight:650}.per .s{display:block}
.fc{display:grid;place-items:center;width:60px;height:60px;border-radius:50%;overflow:hidden;flex:none;background:var(--mw);color:var(--mc);font-weight:650;font-size:19px;line-height:1}.fc img{display:block;width:100%;height:100%;object-fit:cover}
.sp{background:linear-gradient(90deg,var(--pl) 50%,var(--dp) 50%);padding:calc(2.7*var(--c)) 0 calc(2.4*var(--c))}
.r2{display:grid;grid-template-columns:1fr 1fr}.r2 .a,.r2 .z{padding-left:var(--p);padding-right:var(--p);min-width:0}.r2 .a{text-align:right;color:var(--di)}.r2 .z{color:#fff}
.dt{font-size:clamp(16px,calc(1.46*var(--c)),23px);font-weight:600;line-height:1.3}.dt .z{color:var(--on)}
.wd{font-size:clamp(22px,calc(3.05*var(--c)),49px);line-height:1.09;letter-spacing:-.03em;font-weight:640;padding:calc(1.8*var(--c)) 0 calc(2.2*var(--c))}.wd .a{color:var(--di)}.wd p{max-width:12.2em;text-wrap:balance;overflow-wrap:break-word}.wd .a p{margin-left:auto}
.lb{font-size:clamp(15px,calc(1.25*var(--c)),20px);font-weight:600;line-height:1.3;padding-top:calc(1*var(--c));align-items:end}.lb .a,.lb .z{padding-left:calc(2.4*var(--c));padding-right:calc(2.4*var(--c))}.lb i{font-style:normal;font-weight:450}.lb .z{color:var(--on)}
.nb{height:calc(var(--rh)*var(--c));margin-top:8px}.nb .a,.nb .z{padding:0;position:relative}.nb i{position:absolute;top:0;bottom:0;display:block;width:calc(var(--w)*84%)}.nb .a i{right:0;background:var(--dm)}.nb .z i{left:0;background:var(--br)}
.nb b{position:absolute;top:50%;transform:translateY(-50%);line-height:1;font-weight:720;letter-spacing:-.05em;white-space:nowrap;font-size:calc(var(--n)*var(--c));font-family:var(--bf)}.nb .a b{right:calc(var(--g)*var(--c));color:var(--dn)}.nb .z b{left:calc(var(--g)*var(--c));color:var(--ob)}.nb .a b.o{color:var(--di)}.nb .z b.o{color:var(--on)}
.src{font-size:16px;line-height:1.4;padding-top:calc(1.6*var(--c))}
.sec{padding:clamp(64px,calc(7.4*var(--c)),118px) var(--p) 0}.h2{font-size:clamp(32px,calc(3.6*var(--c)),58px)}
.two+.sec{padding-top:clamp(48px,calc(4.6*var(--c)),74px)}.two{display:grid;grid-template-columns:1fr 1fr;gap:calc(4*var(--c));align-items:start}.ld{font-size:clamp(19px,calc(1.7*var(--c)),25px);line-height:1.45;max-width:34em}
.tl{display:grid;grid-template-columns:repeat(var(--k),minmax(0,1fr));margin:clamp(28px,calc(3*var(--c)),44px) calc(-1*var(--p)) 0;list-style:none}.tl .st{padding:30px max(18px,calc(2*var(--c))) 36px;min-height:calc(16*var(--c));font-size:clamp(19px,calc(1.7*var(--c)),25px);line-height:1.22;letter-spacing:-.018em;font-weight:600;display:flex;flex-direction:column;justify-content:space-between;gap:36px;overflow-wrap:break-word}.tl .st:first-child{padding-left:var(--p)}.tl .st b{font-size:17px;letter-spacing:0;font-weight:550}.tl.mx{grid-template-columns:repeat(4,minmax(0,1fr))}.tl.mx .st{padding-left:max(18px,calc(2*var(--c)))}
.did{display:grid;grid-template-columns:repeat(var(--k),minmax(0,1fr));gap:44px 48px;margin-top:clamp(36px,calc(4*var(--c)),64px)}.h3{font-size:clamp(22px,calc(1.95*var(--c)),30px);line-height:1.14;letter-spacing:-.024em;margin-bottom:10px}.did .t{color:var(--qt)}
.q{padding-top:clamp(72px,calc(8*var(--c)),128px);display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:calc(5*var(--c));align-items:end}.q.one{grid-template-columns:1fr}.qb{font-size:clamp(34px,calc(5.6*var(--c)),90px);line-height:1.03;max-width:14em;color:var(--dp)}.qb.md{font-size:clamp(28px,calc(3.7*var(--c)),59px);line-height:1.1;max-width:20em}.qb.sm{font-size:clamp(23px,calc(2.5*var(--c)),40px);line-height:1.2;max-width:28em;letter-spacing:-.02em}.wo{font-size:clamp(17px,calc(1.39*var(--c)),20px);margin-top:24px;display:block;font-style:normal}.q2{border-top:4px solid var(--br);padding-top:20px;font-size:22px;line-height:1.35;font-weight:560}.q2 .wo{font-size:17px;font-weight:400;margin-top:14px;color:var(--qt)}
.pic{margin-top:clamp(64px,calc(7.4*var(--c)),118px);background:var(--pl);padding:clamp(44px,calc(4.6*var(--c)),74px) var(--p);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.7fr);gap:calc(4*var(--c));align-items:center}
.ch{display:grid;grid-template-columns:repeat(var(--k),minmax(0,1fr));gap:max(6px,calc(1*var(--c)));align-items:end}.ch .cb{display:grid;gap:8px;text-align:center;font-size:16px;line-height:1.2}.ch .cb b{font-weight:680;font-size:clamp(15px,calc(1.6*var(--c)),24px);letter-spacing:-.02em}.ch .cb i{display:block;height:calc(var(--h)*max(180px,17*var(--c)));background:var(--dm)}.ch .on i{background:var(--dp)}.ch.mn .cb b{font-size:13px}.ch.mn .cb{font-size:12px}
.sh{display:grid;gap:18px}.sh .sr{display:grid;grid-template-columns:110px 1fr;gap:16px;align-items:center;font-weight:600}.sh .sb{display:flex;height:64px}.sh .sb i{font-style:normal;display:flex;align-items:center;padding:0 14px;font-weight:680;overflow:hidden;width:calc(var(--w)*100%)}.sh .k0{background:var(--dp);color:#fff}.sh .k1{background:var(--br);color:var(--ob)}.sh .ky{display:flex;gap:24px;font-size:16px;flex-wrap:wrap}.sh .ky span{display:flex;gap:8px;align-items:center}.sh .ky i{width:14px;height:14px;display:block}
.kp{list-style:none;border-top:1px solid var(--ln)}.kp .it{padding:16px 0;border-bottom:1px solid var(--ln);font-weight:600;font-size:clamp(19px,calc(1.7*var(--c)),25px);line-height:1.25}
.fx{margin:clamp(64px,calc(7*var(--c)),112px) var(--p) 0;border-top:1px solid var(--ln);padding-top:22px;display:grid;grid-template-columns:repeat(var(--k),minmax(0,1fr));gap:24px 32px;font-size:18px;line-height:1.45}.fx b{display:block;font-weight:500;color:var(--qt);font-size:16px}.fx .v{font-weight:600;color:inherit;overflow-wrap:break-word}
.by{margin-top:clamp(64px,calc(6*var(--c)),96px);background:var(--mc);color:var(--mo);padding:clamp(48px,calc(5*var(--c)),80px) var(--p);display:flex;align-items:center;gap:calc(4*var(--c))}.by .g{flex:1;min-width:0}.by .co{margin:0 0 24px}.by .co .chip{background:#fff;border-radius:9px;padding:7px 9px;display:block}.by .h2{max-width:14em}.pp{display:flex;flex-wrap:wrap;gap:20px 40px;margin-top:28px}.by .fc{background:var(--mz);color:var(--mo)}
.ac{display:grid;gap:12px;flex:none}.ac .bt{background:var(--ma);color:var(--ao);font-size:20px;padding:18px 38px}.ac .se{background:transparent;border:1.5px solid var(--mb);color:var(--mo);padding:16px 36px}.by .bt:focus-visible{outline-color:var(--mo)}
.ft{padding:26px var(--p) 34px;display:flex;flex-wrap:wrap;gap:8px 28px;font-size:16px;color:#55655F}.ft .g{margin-right:auto}.fl{color:inherit;text-decoration:none}.fl:hover,.nl:hover{text-decoration:underline}
@container mpf (max-width:759px){.bar{min-height:68px;padding-top:12px;padding-bottom:12px;gap:14px}.bar .nl{display:none}.co{font-size:18px;gap:9px}.co img{height:30px;max-width:130px}.co .fc{width:36px;height:36px;font-size:13px}.bar .bt{padding:10px 15px;font-size:15px}
.top{grid-template-columns:1fr;gap:26px;padding-top:28px;padding-bottom:32px}.cl{font-size:18px;margin-bottom:16px}.cl img{height:27px}.fc{width:52px;height:52px}
.sp{padding:22px 0 24px}.wd{padding:10px 0 18px}.r2 .a,.r2 .z{padding-left:20px;padding-right:16px}.r2 .z{padding-left:16px;padding-right:20px}.lb{padding-top:14px}.nb .a,.nb .z{padding:0}.nb{height:calc(var(--rp)*var(--c));margin-top:6px}.nb b{font-size:calc(var(--m)*var(--c))}.nb .a b{right:calc(var(--gp,3.6)*var(--c));color:var(--dn)}.nb .z b{left:calc(var(--gp,3.6)*var(--c));color:var(--ob)}.nb .a b.o{color:var(--dn)}.nb .z b.o{color:var(--ob)}.nb .a b.u{color:var(--di)}.nb .z b.u{color:var(--on)}.src .a{grid-column:1/3;text-align:left;background:var(--pl);padding-top:14px;padding-bottom:14px}.src{padding-top:0;margin-bottom:-24px}.sp .src .z{display:none}
.two,.q,.pic,.did{grid-template-columns:1fr;gap:28px}.tl,.tl.mx{grid-template-columns:1fr}.tl .st,.tl.mx .st{padding:20px var(--p) 22px;min-height:0;gap:6px}.q{gap:44px}.pic{gap:26px}.pic .src{padding-top:14px}
.fx{grid-template-columns:1fr 1fr}.by{display:block}.ac{margin-top:30px}.ft .g{width:100%}.sh .sr{grid-template-columns:1fr;gap:6px}.ch.mn .cb.q0 b,.ch.mn .cb.q0 small{visibility:hidden}}
.tx{position:absolute;inset:0;background:rgba(10,18,15,.55)}.tf{position:relative;width:min(500px,100%);background:#fff;color:#10261f;border-radius:22px;padding:40px;font-size:17px;line-height:1.4}.tf .h2{font-size:42px;line-height:1.02;margin-bottom:26px;color:var(--mc);padding-right:40px}.tc{position:absolute;right:26px;top:24px;width:44px;height:44px;display:grid;place-items:center;font-size:32px;line-height:1;color:#55655F;text-decoration:none;border-radius:50%}
.tl1{display:block;font-weight:600;margin-bottom:16px}.ti1{display:block;width:100%;height:56px;margin-top:7px;border:1.5px solid #B9C4BF;border-radius:12px;padding:0 16px;font-family:inherit;font-size:18px;font-weight:450;color:#10261f;background:#fff}.ti1:focus{outline:3px solid var(--mc);outline-offset:1px;border-color:var(--mc)}.tw1{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}.tf .bt{width:100%;border:0;font-family:inherit;font-size:19px;padding:18px;cursor:pointer;margin-top:6px}.tg{display:flex;gap:12px;align-items:center;margin-top:20px;color:#3B5048;font-size:16px}.tg .fc{width:40px;height:40px;font-size:14px}.tb{background:#FBE9E4;color:#7A2413;border-radius:12px;padding:12px 16px;margin-bottom:18px;font-weight:600}
@media (max-width:759px){.tf{padding:28px 20px 24px;border-radius:22px 22px 0 0;width:100%}.tf .h2{font-size:34px;margin-bottom:20px}.tc{right:12px;top:14px}}
.th{padding:clamp(48px,calc(7*var(--c)),112px) var(--p) clamp(80px,calc(12*var(--c)),190px)}.th .fc{width:112px;height:112px;font-size:36px;margin-bottom:34px}.th .h1{color:var(--mc)}.ta{display:flex;flex-wrap:wrap;gap:20px 30px;align-items:center;margin-top:44px;font-size:18px}.ta .bt{font-size:20px;padding:18px 38px}
@media print{.bar,.ac{display:none}}`;

/** Each selector of a plain rule sheet put under the page's own class, three times over: a theme's rules rarely weigh as much. */
export function scoped(css: string): string {
  const at = ".mpf.mpf.mpf ";
  return css.replace(/\n/g, "").replace(/([^{}@]+)\{/g, (m, sel: string) => (/^\s*(?:container|media|font-face)/.test(sel) || /\((?:max|min)-width/.test(sel) ? m : `${sel.split(",").map((x) => at + x.trim()).join(",")}{`));
}
/** The style sheet of every page. `body`: Merlin's own letters for the text; without it a page takes the website's own. */
export function sheet(letters: Letters, body: boolean): string {
  const f = FONTS[letters];
  const fall = letters === "classic" ? "Georgia,serif" : "system-ui,sans-serif";
  return `.mpf.mpf.mpf{all:revert;display:block;container:mpf/inline-size;max-width:none;width:100%;margin:0;padding:0;--hf:"${f.family}",${fall};--hw:${f.weight};--ht:${f.track};--bf:${body ? `"${FONTS.modern.family}",system-ui,sans-serif` : "inherit"}}.mpf.mpf.mpf.mpt{container:none;display:none;font-family:var(--bf);-webkit-font-smoothing:antialiased}.mpf.mpf.mpf.mpt:target,.mpf.mpf.mpf.mpt.on{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;overflow:auto}@media (max-width:759px){.mpf.mpf.mpf.mpt:target,.mpf.mpf.mpf.mpt.on{align-items:flex-end;padding:0}}.mpf.mpf.mpf *{all:revert;box-sizing:border-box;margin:0;padding:0}${scoped(RULES)}`;
}
