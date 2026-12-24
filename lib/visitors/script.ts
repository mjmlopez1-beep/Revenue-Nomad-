/**
 * The one line a website adds:
 *
 *   <script async src="https://merlin.revenuenomad.com/api/visitors/script" data-site="v_..."></script>
 *
 * It sends the site's key, the browser's time zone and one word for the kind of page (or, with data-profiles="/operators/" on
 * Revenue Nomad, which profile), 3 seconds into a page someone is looking at. Never the page's address, the page before it, a
 * cookie or an id, and it stores nothing in the browser. With Global Privacy Control or Do Not Track on, it sends nothing. An
 * error in it, or Merlin being away, is never seen by the page.
 */
export const visitorsScript = (origin: string): string =>
  `(function(){try{var d=document,n=navigator,s=d.currentScript,k=s&&s.getAttribute("data-site"),b=s&&s.getAttribute("data-profiles"),last="";` +
  `if(!k||n.globalPrivacyControl===true||n.doNotTrack==="1"||window.doNotTrack==="1"||n.webdriver)return;` +
  `var z="";try{z=Intl.DateTimeFormat().resolvedOptions().timeZone||""}catch(e){}` +
  `function send(){try{var p=location.pathname.toLowerCase(),o={k:k,z:z};` +
  `if(b){if(p.indexOf(b)!==0)return;var x=p.slice(b.length).split("/")[0];if(!x)return;o.p=x}` +
  `else o.t=/^\\/?(index\\.html?)?$/.test(p)?"home":/pric|rates|packages|plans/.test(p)?"pricing":/about|bio|story/.test(p)?"about":"other";` +
  `fetch(${JSON.stringify(`${origin}/api/visitors`)},{method:"POST",body:JSON.stringify(o),credentials:"omit",referrerPolicy:"origin",keepalive:true}).catch(function(){})}catch(e){}}` +
  `var at=0;setInterval(function(){try{if(location.pathname!==last){last=location.pathname;at=0}if(at<0||d.visibilityState!=="visible")return;at++;if(at>=3){at=-1;send()}}catch(e){}},1000)}catch(e){}})();`;
