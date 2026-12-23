/** The line in a public page's first HTML that remembers a tap made before the page is ready (earlyTap.ts). */
export const EARLY_TAP = `(function(){var s=window.earlyTap={el:null,ready:false};addEventListener("click",function f(e){if(s.ready)return removeEventListener("click",f,true);s.el=e.target&&e.target.closest?e.target.closest("[data-early]"):null},true)})()`;
