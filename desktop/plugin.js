/* Advanced Usage desktop bundle: built from desktop/src with esbuild (npm run build). */
import{PALETTE_AREA as St,ROUTES_AREA as _t,SIDEBAR_NAV_AREA as $t,host as ha,queryClient as fa}from"@hermes/plugin-sdk";var ba=new Intl.NumberFormat("en-GB"),va=new Intl.DateTimeFormat(void 0,{hour:"2-digit",minute:"2-digit",hour12:!1}),ya=new Intl.DateTimeFormat(void 0,{weekday:"short",day:"numeric",month:"short"}),wa=new Intl.DateTimeFormat(void 0,{day:"numeric",month:"short"}),ka=6e4,Na=864e5,Sa=[[1e9,"B"],[1e6,"M"],[1e3,"k"]],F=e=>ba.format(Math.round(e??0));function S(e){let a=Number(e)||0,t=Sa.find(([n])=>Math.abs(a)>=n);return t?`${(a/t[0]).toFixed(1)}${t[1]}`:String(Math.round(a))}function Ne(e){let a=Number(e)||0;return a>=100?`$${F(a)}`:`$${a.toFixed(2)}`}function C(e){return e==null?"\u2013":e>0&&e<1?"<1%":`${Math.round(e)}%`}var k=(e,a=0,t=100)=>Math.max(a,Math.min(t,e??0)),T=e=>va.format(e),ke=(e,a)=>e.toDateString()===a.toDateString();function O(e,a=new Date){return!e||Number.isNaN(e.getTime())?"":ke(e,a)?T(e):ke(e,new Date(a.getTime()+Na))?`tomorrow ${T(e)}`:`${ya.format(e)}, ${T(e)}`}var pe=e=>wa.format(new Date(`${e}T12:00:00`));function Z(e){if(e==null)return"";if(e<60)return`${e}m`;let a=Math.floor(e/60);return a<48?`${a}h ${String(e%60).padStart(2,"0")}m`:`${Math.floor(a/24)}d ${a%24}h`}function ee(e,a=Date.now()){let t=e?new Date(e).getTime():NaN;return Number.isNaN(t)?null:Math.max(0,Math.floor((t-a)/ka))}var _a=6e4,$a=864e5,Ea=["warning","critical"],Se=e=>Ea.indexOf(e)+1;function _e(e,{warn:a,critical:t},n,r=new Date){let i=Object.fromEntries(Object.entries(n??{}).filter(([,c])=>c.until>r.getTime())),s=[];for(let c of e)if(!(c.status==="unavailable"||c.stale))for(let u of c.meters??[]){let o=u.percent_precise,g=o==null?null:o>=t?"critical":o>=a?"warning":null;if(!g)continue;let y=u.resets_at?new Date(u.resets_at):null,H=y?Math.round(y.getTime()/_a):r.toDateString(),z=`${c.id}:${u.key}:${H}`;if(Se(i[z]?.level)>=Se(g))continue;i[z]={level:g,until:y?y.getTime():r.getTime()+$a};let d=y?`, resets ${O(y,r)}`:"";s.push({level:g,message:`${c.title} \xB7 ${u.label} at ${u.percent}%${d}.`})}return{alerts:s,announced:i}}import{Tip as Ma,host as za,useValue as Ia}from"@hermes/plugin-sdk";var ae=6e4,Ta=.03,Ca=75,$e={critical:"Critical",warning:"High",normal:"OK"};function I(e,{warn:a,critical:t}){return e==null?"normal":e>=t?"critical":e>=a?"warning":"normal"}function Ee(e){return(e.meters??[]).filter(a=>a.percent_precise!=null).reduce((a,t)=>a&&a.percent_precise>=t.percent_precise?a:t,void 0)}function Te(e,a=new Date){let{percent_precise:t,window_minutes:n,resets_at:r}=e;if(t==null||!n||!r)return null;let i=new Date(r),s=i.getTime()-n*ae,c=k((a.getTime()-s)/ae,0,n);if(t>=100)return{kind:"over",text:`Limit reached \xB7 frees up ${O(i,a)}`};if(c<n*Ta||t<=0)return{kind:"early",text:"Window just started"};let u=t*(n/c);if(u>=100){let o=new Date(s+c*(100/t)*ae);return{kind:"hot",forecast:u,text:`At this pace you hit 100% around ${O(o,a)}`}}return{kind:u>=Ca?"warm":"ok",forecast:u,text:`On pace for about ${Math.round(u)}% at reset`}}function Ce(e,a=new Date){let{window_minutes:t,resets_at:n}=e;if(!t||!n)return null;let r=(new Date(n).getTime()-a.getTime())/ae;return k((1-r/t)*100)}function Oe(e,a=1){let t=e.filter(r=>r.share<a);if(t.length<2)return e;let n=r=>t.reduce((i,s)=>i+s[r],0);return[...e.filter(r=>r.share>=a),{label:`${t.length} more`,kind:"folded",calls:n("calls"),tokens:n("tokens"),share:n("share"),names:t.map(r=>r.label)}]}function Re(e,a,t,n){let r=[];for(let i of e){let s=i.l?.[a];if(typeof s!="number"||i.t<t)continue;let c=r.at(-1);c&&i.t-c.at(-1)[0]<=n?c.push([i.t,s]):r.push([[i.t,s]])}return r}import{atom as De,host as Oa,queryClient as te,useQuery as de,useValue as Ra}from"@hermes/plugin-sdk";var R="advanced-usage",B="/usage",Le={sources:{},warn:80,critical:95,refreshSec:120,osNotify:!0,showUnavailable:!1,activityWindow:"session",historyHours:24},Ae=[60,3600],Me=[[24,"24 h"],[168,"7 d"],[336,"14 d"]],Da=3e4,La=3e5,Aa=5e4,_=De(Le),ne=De({});function ze(e){_.set({...Le,...e.storage.get("settings",{})}),ne.set(e.storage.get("expanded",{}))}function Ie(e,a){let t={..._.get(),...a};_.set(t),e.storage.set("settings",t)}function Q(e,a){ne.set(a),e.storage.set("expanded",a)}function me(e){let a=String(e?.message??e).replace(/^\d{3}:\s*/,"");try{return JSON.parse(a).message??a}catch{return a}}var re=(e,a)=>e.rest(a,{timeoutMs:Da});function Ue(e,a){return e.filter(t=>a[t.id]??t.default).map(t=>t.id)}var He=e=>({queryKey:[R,"sources"],queryFn:()=>re(e,"/sources").then(a=>a.sources),staleTime:1/0});function Pe(e,a){let t=new URLSearchParams;return e&&t.set("ids",e.join(",")),a&&t.set("force","true"),`/overview?${t}`}async function Fe(e){try{return Ue(await te.fetchQuery(He(e)),_.get().sources)}catch{return null}}var fe=(e,a)=>({queryKey:[R,"overview",a?.join(",")??""],queryFn:()=>re(e,Pe(a)),staleTime:Aa}),ge=e=>de(He(e));function ie(e){let a=Ra(_),t=ge(e).data,n=t?Ue(t,a.sources):null;return de({...fe(e,n),refetchInterval:a.refreshSec*1e3,refetchOnWindowFocus:!1,placeholderData:r=>r,retry:!1})}function Be(e,a){return de({queryKey:[R,"history",a],queryFn:()=>re(e,`/history?hours=${a}`),staleTime:6e4,refetchInterval:La,placeholderData:t=>t})}async function se(e){return te.fetchQuery(fe(e,await Fe(e)))}async function oe(e){let a=await Fe(e);try{te.setQueryData(fe(e,a).queryKey,await re(e,Pe(a,!0))),te.invalidateQueries({queryKey:[R,"history"]})}catch(t){Oa.notify({kind:"error",message:`Advanced Usage: ${me(t)}`})}}import{jsx as qe,jsxs as Fa}from"react/jsx-runtime";var Ua={critical:"var(--ui-red)",warning:"var(--ui-status-warning, var(--ui-yellow))",normal:"var(--ui-accent)"},Ha={display:"inline-flex",alignItems:"center",gap:6,height:"100%",padding:"0 6px",border:0,background:"none",font:"inherit",fontSize:11,fontVariantNumeric:"tabular-nums",color:"var(--ui-text-tertiary)",cursor:"pointer"},Pa=e=>({width:7,height:7,borderRadius:"50%",background:Ua[e]});function We({ctx:e}){let a=Ia(_),{data:t}=ie(e),n=t?.hottest,r=(t?.cards??[]).filter(i=>i.status!=="unavailable").flatMap(i=>(i.meters??[]).filter(s=>s.percent!=null).map(s=>`${i.title} \xB7 ${s.label}: ${s.percent}%`));return qe(Ma,{label:r.length?r.join(`
`):"Advanced Usage",children:Fa("button",{type:"button",style:Ha,onClick:()=>za.navigate(B),children:[qe("span",{style:Pa(I(n?.percent_precise,a))}),n?`Usage ${n.percent}%`:"Usage"]})})}import{useValue as da}from"@hermes/plugin-sdk";import{useState as yt}from"react";import{Codicon as Ke,Tip as je}from"@hermes/plugin-sdk";import{jsx as N,jsxs as le}from"react/jsx-runtime";function q({icon:e,label:a,pressed:t,spinning:n,onClick:r}){return N(je,{label:a,children:N("button",{type:"button",className:"au-icon-button","aria-label":a,"aria-pressed":t,onClick:r,children:N(Ke,{name:e,spinning:n})})})}function W({label:e,options:a,value:t,onChange:n}){return N("div",{className:"au-segments",role:"group","aria-label":e,children:a.map(([r,i])=>N("button",{type:"button","aria-pressed":r===t,onClick:()=>n(r),children:i},r))})}function ue({share:e,colour:a}){let t=e>0?Math.max(1.5,k(e)):0;return N("span",{className:"au-share","aria-hidden":"true",children:N("i",{style:{width:`${t}%`,background:a}})})}function K({tone:e="warning",children:a}){return le("p",{className:`au-banner is-${e}`,role:"status",children:[N(Ke,{name:e==="error"?"error":"warning"}),N("span",{children:a})]})}function U({value:e,label:a,hint:t}){let n=le("div",{className:"au-stat",children:[N("b",{children:e}),N("span",{children:a})]});return t?N(je,{label:t,children:n}):n}function j({title:e,aside:a,className:t="",children:n}){return le("section",{className:`au-card ${t}`,children:[e&&le("header",{className:"au-card-head",children:[N("h2",{children:e}),a]}),n]})}import{jsx as X,jsxs as Y}from"react/jsx-runtime";function Ba(e,a){if(!e)return a?"Usage could not be read":"Reading your usage sources\u2026";let{hottest:t,generated_at:n}=e;return`${t?`Highest: ${t.card_title} \xB7 ${t.label} ${t.percent}%`:"No limits to report"} \xB7 updated ${T(new Date(n))}`}function Ge({data:e,claude:a,failed:t,fetching:n,settingsOpen:r,onOpenLink:i,onRefresh:s,onToggleSettings:c}){let u=a?.stale;return Y("header",{className:"au-header",children:[Y("div",{className:"au-title",children:[Y("h1",{children:["Usage",a?.plan&&Y("span",{className:"au-pill",children:["Claude ",a.plan]}),a&&X("span",{className:`au-pill ${u?"is-stale":"is-live"}`,children:u?"Stale":"Live"})]}),X("p",{children:Ba(e,t)})]}),Y("div",{className:"au-header-tools",children:[a?.link&&X(q,{icon:"link-external",label:"Open usage on claude.ai",onClick:()=>i(a.link.url)}),X(q,{icon:"refresh",label:"Refresh now",spinning:n,onClick:s}),X(q,{icon:"settings-gear",label:"Settings",pressed:r,onClick:c})]})]})}import{useState as qa}from"react";import{Fragment as Xe,jsx as h,jsxs as A}from"react/jsx-runtime";var J=600,xe=140,Wa=1200,he=24,Ka=[0,.25,.5,.75,1],ja=.03,Ve=["accent","purple","green","orange","cyan","yellow"].map(e=>`var(--ui-${e})`),Ga=new Intl.DateTimeFormat(void 0,{weekday:"short",day:"numeric"}),Qe=(e,a,t)=>(e-a)/(t-a)*J,L=e=>xe-k(e)/100*xe,Va=(e,a,t)=>e.map(([n,r])=>`${Qe(n,a,t).toFixed(1)},${L(r).toFixed(1)}`);function Qa({run:e,colour:a,faint:t,marked:n,start:r,end:i}){let s={stroke:a,vectorEffect:"non-scaling-stroke",strokeLinecap:"round",strokeLinejoin:"round"},[c,u]=e.at(-1),o=`${Qe(c,r,i)},${L(u)}`;return A("g",{opacity:t?.5:1,children:[e.length>1&&h("polyline",{points:Va(e,r,i).join(" "),fill:"none",strokeWidth:t?1:2,...s}),(n||e.length===1)&&h("polyline",{points:`${o} ${o}`,strokeWidth:t?3:5,...s})]})}function Ya({point:e,series:a,start:t,end:n,now:r}){let i=(e.t-t)/(n-t)*100;return A(Xe,{children:[h("i",{className:"au-chart-guide",style:{left:`${i}%`}}),A("div",{className:`au-chart-reading${i>60?" is-left":""}`,style:{left:`${i}%`},children:[h("b",{children:O(new Date(e.t*1e3),r)}),a.map(({key:s,label:c,colour:u})=>typeof e.l?.[s]=="number"&&A("span",{children:[h("i",{style:{background:u}}),c,h("em",{children:C(e.l[s])})]},s))]})]})}function Ye({ctx:e,meters:a,settings:t,now:n,onRange:r}){let i=t.historyHours,s=Be(e,i).data?.points??[],[c,u]=qa(null),o=n.getTime()/1e3,g=o-i*3600,y=a.map((d,w)=>({key:d.key,label:d.label,colour:Ve[w%Ve.length],faint:i>he&&d.window_minutes<he*60,runs:Re(s,d.key,g,Wa)})).filter(({runs:d})=>d.length>0);function H(d){let w=d.currentTarget.getBoundingClientRect(),p=g+(d.clientX-w.left)/w.width*(o-g),P=V=>Math.abs(V.t-p),D=s.reduce((V,we)=>V&&P(V)<=P(we)?V:we,null);u(D&&D.t>=g&&P(D)<=(o-g)*ja?D:null)}let z=d=>{if(d===1)return"now";let w=new Date((g+d*(o-g))*1e3);return i<=he?T(w):Ga.format(w)};return h(j,{title:"Limits over time",aside:h(W,{label:"Range",options:Me,value:i,onChange:r}),className:"au-history",children:y.length===0?h("p",{className:"au-faint",children:"Nothing recorded in this range yet. A reading is kept every five minutes while Hermes runs."}):A(Xe,{children:[A("div",{className:"au-chart",onPointerMove:H,onPointerLeave:()=>u(null),children:[A("svg",{viewBox:`0 0 ${J} ${xe}`,preserveAspectRatio:"none",role:"img","aria-label":"Plan limits over time",children:[[0,50,100].map(d=>h("line",{className:"au-chart-grid",x1:0,x2:J,y1:L(d),y2:L(d)},d)),h("line",{className:"au-chart-threshold is-warning",x1:0,x2:J,y1:L(t.warn),y2:L(t.warn)}),h("line",{className:"au-chart-threshold is-critical",x1:0,x2:J,y1:L(t.critical),y2:L(t.critical)}),y.flatMap(({key:d,colour:w,faint:p,runs:P})=>P.map(D=>h(Qa,{run:D,colour:w,faint:p,marked:D===P.at(-1),start:g,end:o},`${d}${D[0][0]}`)))]}),h("span",{className:"au-chart-scale is-top",children:"100%"}),h("span",{className:"au-chart-scale is-middle",children:"50%"}),c&&h(Ya,{point:c,series:y,start:g,end:o,now:n})]}),h("div",{className:"au-chart-axis",children:Ka.map(d=>h("span",{children:z(d)},d))}),h("ul",{className:"au-legend",children:y.map(({key:d,label:w,colour:p})=>A("li",{children:[h("i",{style:{background:p}}),w]},d))})]})})}import{Tip as Je}from"@hermes/plugin-sdk";import{jsx as b,jsxs as $}from"react/jsx-runtime";function Xa({meter:e}){let{scope:a,models:t=[]}=e;return $("div",{className:"au-scope",children:[a.allowance_of_weekly!=null&&$("p",{children:[a.name," may use up to ",a.allowance_of_weekly,"% of the weekly allowance, and has used"," ",a.share_of_weekly??0,"% of it."]}),t.map(n=>$("p",{className:"au-scope-model",children:[b("code",{children:n.label}),$("span",{children:[S(n.calls)," calls \xB7 ",S(n.tokens)," tokens this week"]})]},n.label)),t.length===0&&$("p",{children:["No ",a.name," calls recorded on this machine this week."]})]})}function Ja({meter:e,level:a,settings:t,now:n}){let r=k(e.percent_precise),i=Ce(e,n),s=`${C(r)} used`;return b(Je,{label:i==null?s:`${s} \xB7 ${C(i)} of the window has passed (the mark)`,children:$("div",{className:"au-track",role:"progressbar","aria-label":e.label,"aria-valuenow":Math.round(r),"aria-valuemin":0,"aria-valuemax":100,children:[b("i",{className:`au-track-fill is-${a}`,style:{width:`${r}%`}}),b("i",{className:"au-track-threshold",style:{left:`${t.warn}%`}}),b("i",{className:"au-track-threshold",style:{left:`${t.critical}%`}}),i!=null&&b("i",{className:"au-track-now",style:{left:`${i}%`}})]})})}function Ze({meter:e,settings:a,now:t}){let n=I(e.percent_precise,a),r=Te(e,t),i=e.resets_at?new Date(e.resets_at):null,s=ee(e.resets_at,t.getTime()),c=e.scope&&e.scope.anthropic_name!==e.scope.name,u=b("h3",{children:e.label});return $("article",{className:`au-limit is-${n}`,children:[$("header",{children:[c?b(Je,{label:`Anthropic calls this limit \u201C${e.scope.anthropic_name}\u201D`,children:u}):u,b("span",{className:`au-badge is-${n}`,children:$e[n]})]}),$("p",{className:"au-limit-figure",children:[$("b",{children:[e.percent??Math.round(e.percent_precise??0),"%"]}),b("span",{children:"used"})]}),b(Ja,{meter:e,level:n,settings:a,now:t}),$("p",{className:"au-limit-reset",children:[b("span",{children:e.detail??(s==null?"":`Resets in ${Z(s)}`)}),b("span",{children:i&&O(i,t)})]}),r&&b("p",{className:`au-pace is-${r.kind}`,children:r.text}),e.scope&&b(Xa,{meter:e})]})}import{Tip as aa,profileColor as Za}from"@hermes/plugin-sdk";import{Fragment as ot,jsx as m,jsxs as E}from"react/jsx-runtime";var et="var(--ui-accent)",at="var(--ui-orange)",tt="var(--ui-text-quaternary)",nt=[["cache_read_tokens","cache read","var(--ui-blue)"],["cache_write_tokens","cache write","var(--ui-purple)"],["input_tokens","input","var(--ui-green)"],["output_tokens","output","var(--ui-accent)"]];function rt(e){return e.kind==="claude_code"?at:e.kind==="folded"?tt:Za(e.label)??et}function it(e){return e.kind==="hermes"?`Hermes \xB7 ${e.label}`:e.kind==="claude_code"?`${e.label} \xB7 local transcripts`:e.label}function ta({parts:e,label:a}){return m("div",{className:"au-stack",role:"img","aria-label":a,children:e.filter(t=>t.share>0).map(t=>m(aa,{label:`${t.label}: ${C(t.share)}`,children:m("i",{style:{flexGrow:t.share,background:t.colour}})},t.label))})}function st({totals:e}){let a=nt.map(([t,n,r])=>({label:n,colour:r,share:e.tokens?e[t]/e.tokens*100:0})).filter(t=>t.share>0);return a.length===0?null:E("div",{className:"au-mix",children:[m(ta,{parts:a,label:"Tokens by kind"}),m("ul",{className:"au-legend",children:a.map(t=>E("li",{children:[m("i",{style:{background:t.colour}}),t.label," ",C(t.share)]},t.label))})]})}function ea({swatch:e,name:a,share:t,colour:n,figures:r,hint:i}){let s=E("li",{children:[m("i",{className:"au-swatch",style:{background:e}}),m("span",{className:"au-row-name",children:a}),m(ue,{share:t,colour:n}),m("span",{className:"au-row-figures",children:r})]});return i?m(aa,{label:i,children:s}):s}function na({card:e,windowKey:a,onWindow:t}){let n=e.tabs?.items??[],r=n.find(o=>o.key===a)??n[0];if(!r?.totals)return null;let{totals:i,models:s=[]}=r,c=Oe(r.sources??[]).map(o=>({...o,colour:rt(o)})),u=Object.fromEntries((e.meters??[]).flatMap(o=>(o.models??[]).map(g=>[g.label,o.scope?.name])));return E(j,{title:"What used the plan",aside:m(W,{label:"Window",options:n.map(({key:o,label:g})=>[o,g]),value:r.key,onChange:t}),children:[E("div",{className:"au-stats",children:[m(U,{value:S(i.calls),label:"API calls",hint:`${F(i.calls)} model requests`}),m(U,{value:S(i.tokens),label:"tokens",hint:`${F(i.tokens)} tokens of every kind`}),m(U,{value:S(i.output_tokens),label:"output tokens"})]}),i.tokens===0&&m("p",{className:"au-faint",children:"Nothing on this machine used the plan in this window."}),m(st,{totals:i}),c.length>0&&E("div",{className:"au-breakdown",children:[m("h3",{children:"By source"}),m(ta,{parts:c,label:"Tokens by source"}),m("ul",{className:"au-rows",children:c.map(o=>m(ea,{swatch:o.colour,name:it(o),share:o.share,colour:o.colour,figures:`${S(o.tokens)} \xB7 ${C(o.share)}`,hint:o.names?.join(", ")},o.label))})]}),s.length>0&&E("div",{className:"au-breakdown",children:[m("h3",{children:"By model"}),m("ul",{className:"au-rows",children:s.map(o=>m(ea,{name:E(ot,{children:[m("code",{children:o.label}),u[o.label]&&E("span",{className:"au-tag",children:[u[o.label]," limit"]})]}),share:o.share,colour:"var(--ui-accent)",figures:`${S(o.calls)} calls \xB7 ${S(o.tokens)}`},o.label))})]}),e.surfaces?.length>0&&E("p",{className:"au-faint",children:["Anthropic's own split this week:"," ",e.surfaces.map(o=>`${o.label} ${o.share_percent}%`).join(" \xB7 "),". Hermes signed in with a Claude plan counts as Claude Code there."]}),e.tabs.note&&m("p",{className:"au-faint",children:e.tabs.note})]})}import{useEffect as lt,useState as ut}from"react";import{jsx as v,jsxs as M}from"react/jsx-runtime";function be({label:e,value:a,range:[t,n],onCommit:r}){let[i,s]=ut(String(a));lt(()=>s(String(a)),[a]);function c(){let u=Number(i),o=i.trim()&&Number.isFinite(u)?k(Math.round(u),t,n):a;s(String(o)),o!==a&&r(o)}return M("label",{className:"au-field",children:[v("span",{children:e}),v("input",{type:"number",min:t,max:n,value:i,onChange:u=>s(u.target.value),onBlur:c,onKeyDown:u=>u.key==="Enter"&&c()})]})}function ve({label:e,about:a,checked:t,onChange:n}){return M("label",{className:"au-toggle",children:[v("input",{type:"checkbox",checked:t,onChange:r=>n(r.target.checked)}),M("span",{children:[e,a&&v("small",{children:a})]})]})}function ra({ctx:e,settings:a,onChange:t,onClose:n}){let r=ge(e).data??[];return v(j,{title:"Settings",aside:v(q,{icon:"close",label:"Close settings",onClick:n}),className:"au-settings",children:M("div",{className:"au-settings-columns",children:[M("fieldset",{children:[v("legend",{children:"Sources"}),r.map(i=>v(ve,{label:i.title,about:i.about,checked:a.sources[i.id]??i.default,onChange:s=>t({sources:{...a.sources,[i.id]:s}})},i.id)),v(ve,{label:"List the sources that are not connected",about:"With the reason each one could not be read.",checked:a.showUnavailable,onChange:i=>t({showUnavailable:i})})]}),M("div",{children:[M("fieldset",{children:[v("legend",{children:"Alerts"}),v(be,{label:"Warn at (%)",value:a.warn,range:[1,a.critical-1],onCommit:i=>t({warn:i})}),v(be,{label:"Critical at (%)",value:a.critical,range:[a.warn+1,100],onCommit:i=>t({critical:i})}),v(ve,{label:"Notify through the operating system",about:"When Hermes is in the background. Each limit alerts once per window and level.",checked:a.osNotify,onChange:i=>t({osNotify:i})})]}),M("fieldset",{children:[v("legend",{children:"Refresh"}),v(be,{label:"Every (seconds)",value:a.refreshSec,range:Ae,onCommit:i=>t({refreshSec:i})})]})]})]})})}import{Codicon as ye,Tip as ct}from"@hermes/plugin-sdk";import{useState as sa}from"react";import{jsx as l,jsxs as f}from"react/jsx-runtime";var pt={hermes:"hubot",nous:"credit-card","openai-codex":"code",openrouter:"arrow-swap",anthropic:"key",claude:"sparkle"},dt=2,mt=16;function ia({meter:e,settings:a,now:t}){let n=I(e.percent_precise,a),r=ee(e.resets_at,t.getTime());return f("div",{className:"au-meter",children:[f("p",{children:[l("span",{children:e.label}),f("span",{children:[e.percent??"\u2013","%",r!=null&&` \xB7 resets in ${Z(r)}`]})]}),l("div",{className:"au-track is-small",children:l("i",{className:`au-track-fill is-${n}`,style:{width:`${k(e.percent_precise)}%`}})})]})}function oa({sections:e}){if(e.length===0)return null;let a=e.map(t=>f("div",{className:"au-breakdown",children:[l("h3",{children:t.title}),l("ul",{className:"au-rows",children:t.rows.map(n=>{let r=f("li",{className:n.share==null?"is-plain":void 0,children:[l("span",{className:"au-row-name",children:n.label}),n.share!=null&&l(ue,{share:n.share,colour:"var(--ui-accent)"}),l("span",{className:"au-row-figures",children:n.value})]},n.label);return n.hint?l(ct,{label:n.hint,children:r},n.label):r})})]},t.title));return l("div",{className:"au-sections",children:a})}function ft({tabs:e}){let[a,t]=sa(e.items[0].key),n=e.items.find(r=>r.key===a)??e.items[0];return f("div",{className:"au-windows",children:[f("header",{className:"au-card-head",children:[l("h3",{children:e.title}),l(W,{label:e.title,options:e.items.map(({key:r,label:i})=>[r,i]),value:n.key,onChange:t})]}),n.stats?.length>0&&l("div",{className:"au-stats",children:n.stats.map(r=>l(U,{...r},r.label))}),l(oa,{sections:n.sections??[]}),e.note&&l("p",{className:"au-faint",children:e.note})]})}function gt({days:e}){let[a,t]=sa(null),n=e.some(s=>s.cost>0)?"cost":"tokens",r=Math.max(...e.map(s=>s[n])),i=a??e.at(-1);return f("div",{className:"au-daily",children:[f("p",{className:"au-daily-reading",children:[l("b",{children:pe(i.date)}),f("span",{children:[Ne(i.cost)," \xB7 ",S(i.tokens)," tokens \xB7 ",F(i.calls)," calls"]})]}),l("div",{className:"au-bars",role:"img","aria-label":`${n==="cost"?"Estimated cost":"Tokens"} per day`,children:e.map(s=>l("i",{className:s===i?"is-shown":void 0,onPointerEnter:()=>t(s),onPointerLeave:()=>t(null),children:l("b",{style:{height:`${r?Math.max(s[n]>0?2:0,s[n]/r*100):0}%`}})},s.date))}),f("p",{className:"au-chart-axis",children:[l("span",{children:pe(e[0].date)}),l("span",{children:n==="cost"?"estimated cost per day":"tokens per day"}),l("span",{children:"today"})]})]})}function ht(e,a){let t=Ee(e);if(t)return{value:`${t.percent}%`,label:t.label,level:I(t.percent_precise,a)};let n=(e.stats??[]).find(r=>String(r.value).length<=mt);return n?{value:n.value,label:n.label,level:"normal"}:null}function la({card:e,open:a,settings:t,now:n,onToggle:r,onOpenLink:i}){let s=ht(e,t),c=e.meters??[],u=e.status==="error";return f("section",{className:`au-card au-source${e.daily?" is-wide":""}${a?" is-open":""}`,children:[f("button",{type:"button",className:"au-source-head","aria-expanded":a,onClick:r,children:[l("span",{className:"au-source-icon",children:l(ye,{name:pt[e.id]??e.icon??"pulse"})}),f("span",{className:"au-source-name",children:[f("b",{children:[e.title,e.stale&&l("small",{children:" \xB7 stale"})]}),e.subtitle&&l("small",{children:e.subtitle})]}),s&&f("span",{className:`au-source-lead is-${u?"critical":s.level}`,children:[l("b",{children:s.value}),l("small",{children:s.label})]}),l(ye,{name:"chevron-right",className:"au-chevron"})]}),!a&&c.slice(0,dt).map(o=>l(ia,{meter:o,settings:t,now:n},o.key)),!a&&u&&l(K,{tone:"error",children:e.message}),a&&f("div",{className:"au-source-body",children:[e.message&&l(K,{tone:u?"error":"warning",children:e.message}),f("div",{className:"au-source-main",children:[c.map(o=>l(ia,{meter:o,settings:t,now:n},o.key)),e.stats?.length>0&&l("div",{className:"au-stats",children:e.stats.map(o=>l(U,{...o},o.label))}),e.daily?.length>0&&l(gt,{days:e.daily}),l(oa,{sections:e.sections??[]})]}),e.tabs?.items?.length>0&&l(ft,{tabs:e.tabs}),f("footer",{children:[(e.details??[]).map(o=>l("p",{className:"au-faint",children:o},o)),f("p",{className:"au-source-foot",children:[l("span",{children:e.fetched_at&&`${e.stale?"Last reading":"Updated"} ${T(new Date(e.fetched_at))}`}),e.link&&f("button",{type:"button",className:"au-link",onClick:()=>i(e.link.url),children:[e.link.label,l(ye,{name:"link-external"})]})]})]})]})]})}function ua({cards:e}){return f("section",{className:"au-card is-dashed",children:[l("header",{className:"au-card-head",children:f("h2",{children:["Not connected \xB7 ",e.length]})}),l("ul",{className:"au-rows",children:e.map(a=>f("li",{className:"is-plain",children:[l("span",{className:"au-row-name",children:a.title}),l("span",{className:"au-row-figures",children:a.message})]},a.id))})]})}import{useEffect as xt,useState as bt}from"react";function ca(e=3e4){let[a,t]=bt(()=>new Date);return xt(()=>{let n=setInterval(()=>t(new Date),e);return()=>clearInterval(n)},[e]),a}var pa=`/* Advanced Usage. Theme variables only, so the page follows the active theme; classes are prefixed au-. */

.au {
  --au-warn: var(--ui-status-warning, var(--ui-yellow));
  --au-danger: var(--ui-red);
  --au-line: var(--ui-stroke-secondary);
  --au-fill: color-mix(in srgb, var(--ui-text-primary) 4%, transparent);
  --au-fill-strong: color-mix(in srgb, var(--ui-text-primary) 9%, transparent);
  --au-accent-soft: color-mix(in srgb, var(--ui-accent) 14%, transparent);
  --au-accent-line: color-mix(in srgb, var(--ui-accent) 45%, transparent);
  --au-mono: var(--font-mono, ui-monospace, monospace);

  box-sizing: border-box;
  height: 100%;
  overflow: hidden auto;
  padding: 14px 16px 28px;
  color: var(--ui-text-primary);
  font-size: 13px;
  line-height: 1.45;
  container-type: inline-size;
  scrollbar-width: thin;
  scrollbar-color: var(--au-fill-strong) transparent;
}
.au *,
.au *::before {
  box-sizing: border-box;
}
.au button,
.au input {
  font: inherit;
  color: inherit;
}
.au button {
  cursor: pointer;
}
.au :focus-visible {
  outline: 2px solid var(--ui-accent);
  outline-offset: 1px;
}
.au .codicon {
  font-size: 14px;
  flex: none;
}
.au h1,
.au h2,
.au h3,
.au p,
.au ul,
.au fieldset,
.au legend {
  margin: 0;
  padding: 0;
  border: 0;
  list-style: none;
}
.au small {
  font-size: 11px;
  color: var(--ui-text-quaternary);
}
.au code {
  font: 11.5px var(--au-mono);
}
.au-faint,
.au-empty {
  font-size: 11.5px;
  color: var(--ui-text-tertiary);
}
.au-empty {
  padding: 28px;
  border: 1px dashed var(--au-line);
  border-radius: 12px;
  text-align: center;
}
.au-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 1240px;
  margin: 0 auto;
}

/* Header. The top-right corner belongs to the app: its close button and the window controls. */

.au-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  padding-inline-end: calc(max(var(--portal-space-tight, 0.75rem), var(--window-controls-right, 0px)) + 2.75rem);
  -webkit-app-region: no-drag;
}
.au-title {
  min-width: 0;
}
.au-title h1 {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 650;
  letter-spacing: 0.01em;
}
.au-title p {
  overflow: hidden;
  font-size: 12px;
  color: var(--ui-text-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.au-header-tools {
  display: flex;
  gap: 2px;
  margin-left: auto;
}
.au-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 8px;
  border: 1px solid var(--au-line);
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--ui-text-secondary);
  white-space: nowrap;
}
.au-pill.is-live,
.au-pill.is-stale {
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}
.au-pill.is-live {
  border-color: var(--au-accent-line);
  color: var(--ui-accent);
}
.au-pill.is-stale {
  color: var(--ui-text-quaternary);
}
.au-pill.is-live::before,
.au-pill.is-stale::before {
  content: '';
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}
.au-pill.is-live::before {
  animation: au-pulse 1.8s ease-in-out infinite;
}
@keyframes au-pulse {
  50% {
    opacity: 0.35;
  }
}

/* Controls */

.au-icon-button {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 7px;
  background: none;
  color: var(--ui-text-secondary);
}
.au .au-icon-button {
  color: var(--ui-text-secondary);
}
.au-icon-button:hover {
  background: var(--au-fill-strong);
}
.au .au-icon-button[aria-pressed='true'] {
  background: var(--au-accent-soft);
  color: var(--ui-accent);
}
.au-segments {
  display: inline-flex;
  flex: none;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--au-fill-strong);
}
.au-segments button {
  height: 22px;
  padding: 0 9px;
  border: 0;
  border-radius: 6px;
  background: none;
  font-size: 11.5px;
  color: var(--ui-text-secondary);
}
.au .au-segments button[aria-pressed='true'] {
  background: var(--au-accent-soft);
  color: var(--ui-accent);
  font-weight: 600;
}
.au-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0;
  border: 0;
  background: none;
  font-size: 11.5px;
}
.au .au-link {
  color: var(--ui-accent);
}
.au .au-link .codicon {
  font-size: 12px;
}
.au-banner {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 11px;
  border: 1px solid color-mix(in srgb, var(--au-warn) 45%, transparent);
  border-radius: 10px;
  background: color-mix(in srgb, var(--au-warn) 8%, transparent);
  font-size: 12px;
  color: var(--ui-text-secondary);
}
.au-banner .codicon {
  margin-top: 2px;
  color: var(--au-warn);
}
.au-banner.is-error {
  border-color: color-mix(in srgb, var(--au-danger) 50%, transparent);
  background: color-mix(in srgb, var(--au-danger) 8%, transparent);
}
.au-banner.is-error .codicon {
  color: var(--au-danger);
}
.au-tag {
  display: inline-flex;
  align-items: center;
  height: 16px;
  margin-left: 6px;
  padding: 0 6px;
  border: 1px solid var(--au-accent-line);
  border-radius: 5px;
  font-size: 9.5px;
  font-weight: 650;
  color: var(--ui-accent);
  white-space: nowrap;
}

/* Cards */

.au-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--au-line);
  border-radius: 14px;
  background: var(--au-fill);
}
.au-card.is-dashed {
  border-style: dashed;
  background: none;
}
.au-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 26px;
}
.au-card h2,
.au-card h3,
.au legend {
  font-size: 10.5px;
  font-weight: 650;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ui-text-tertiary);
}
.au-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(92px, 1fr));
  gap: 10px;
}
.au-stat {
  min-width: 0;
}
.au-stat b {
  display: block;
  overflow: hidden;
  font-size: 17px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.au-stat span {
  display: block;
  font-size: 10.5px;
  color: var(--ui-text-tertiary);
}
.au-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-size: 11px;
  color: var(--ui-text-tertiary);
}
.au-legend i {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 5px;
  border-radius: 2px;
}

/* Limit tiles */

.au-limits {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 12px;
}
.au-limit {
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--au-line);
  border-radius: 14px;
  background: var(--au-fill);
}
.au-limit.is-warning {
  border-color: color-mix(in srgb, var(--au-warn) 50%, transparent);
}
.au-limit.is-critical {
  border-color: color-mix(in srgb, var(--au-danger) 55%, transparent);
  background: color-mix(in srgb, var(--au-danger) 6%, transparent);
}
.au-limit header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.au .au-limit h3 {
  overflow: hidden;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0;
  text-transform: none;
  color: var(--ui-text-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.au-badge {
  padding: 1px 8px;
  border: 1px solid var(--au-line);
  border-radius: 999px;
  font-size: 10px;
  font-weight: 650;
  color: var(--ui-text-tertiary);
  white-space: nowrap;
}
.au-badge.is-warning {
  border-color: color-mix(in srgb, var(--au-warn) 55%, transparent);
  background: color-mix(in srgb, var(--au-warn) 16%, transparent);
  color: var(--au-warn);
}
.au-badge.is-critical {
  border-color: color-mix(in srgb, var(--au-danger) 55%, transparent);
  background: color-mix(in srgb, var(--au-danger) 16%, transparent);
  color: var(--au-danger);
}
.au-limit-figure {
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.au-limit-figure b {
  font-size: 32px;
  font-weight: 650;
  line-height: 1;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}
.au-limit-figure span {
  font-size: 11.5px;
  color: var(--ui-text-tertiary);
}
.au-track {
  position: relative;
  height: 8px;
  border-radius: 5px;
  background: var(--au-fill-strong);
}
.au-track.is-small {
  height: 5px;
}
.au-track i {
  position: absolute;
  top: 0;
  bottom: 0;
}
.au-track-fill {
  left: 0;
  border-radius: 5px;
  background: var(--ui-accent);
  transition: width 0.5s ease;
}
.au-track-fill.is-warning {
  background: var(--au-warn);
}
.au-track-fill.is-critical {
  background: var(--au-danger);
}
.au-track-threshold {
  width: 1px;
  background: var(--ui-text-quaternary);
  opacity: 0.6;
}
.au .au-track-now {
  top: -3px;
  bottom: -3px;
  width: 2px;
  margin-left: -1px;
  border-radius: 1px;
  background: var(--ui-text-primary);
}
.au-limit-reset {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: var(--ui-text-tertiary);
  font-variant-numeric: tabular-nums;
}
.au-pace {
  font-size: 11.5px;
  color: var(--ui-text-secondary);
}
.au-pace.is-warm {
  color: var(--au-warn);
}
.au-pace.is-hot,
.au-pace.is-over {
  color: var(--au-danger);
  font-weight: 550;
}
.au-scope {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-top: 9px;
  border-top: 1px dashed var(--au-line);
  font-size: 11px;
  color: var(--ui-text-tertiary);
}
.au-scope-model {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  color: var(--ui-text-secondary);
}
.au-skeleton {
  height: 150px;
  border-radius: 14px;
  background: linear-gradient(90deg, var(--au-fill), var(--au-fill-strong), var(--au-fill));
  background-size: 200% 100%;
  animation: au-shimmer 1.4s linear infinite;
}
@keyframes au-shimmer {
  to {
    background-position: -200% 0;
  }
}

/* What used the plan, and every other breakdown */

.au-columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: start;
  gap: 12px;
}
.au-stack-column {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.au-mix,
.au-breakdown {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.au-stack {
  display: flex;
  gap: 2px;
  height: 10px;
  border-radius: 5px;
  overflow: hidden;
}
.au-stack i {
  min-width: 3px;
}
.au-rows {
  display: flex;
  flex-direction: column;
}
.au-rows li {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) minmax(48px, 110px) minmax(96px, auto);
  align-items: center;
  gap: 8px;
  padding: 4px 4px;
  border-radius: 6px;
  font-size: 12px;
}
.au-rows li:hover {
  background: var(--au-fill-strong);
}
.au-rows li:not(:has(.au-swatch)) {
  grid-template-columns: minmax(0, 1fr) minmax(48px, 110px) minmax(96px, auto);
}
.au-rows li.is-plain {
  grid-template-columns: minmax(0, 1fr) auto;
}
.au-swatch {
  width: 8px;
  height: 8px;
  border-radius: 2px;
}
.au-row-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.au-row-figures {
  font-size: 11px;
  color: var(--ui-text-tertiary);
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}
.au-rows li.is-plain .au-row-figures {
  overflow: hidden;
  max-width: 62cqw;
  text-overflow: ellipsis;
}
.au-share {
  display: block;
  height: 5px;
  border-radius: 3px;
  background: var(--au-fill-strong);
  overflow: hidden;
}
.au-share i {
  display: block;
  height: 100%;
  border-radius: 3px;
  transition: width 0.4s ease-out;
}

/* Limits over time */

.au-chart {
  position: relative;
  cursor: crosshair;
}
.au-chart svg {
  display: block;
  width: 100%;
  height: 150px;
  overflow: visible;
}
.au-chart-grid {
  stroke: var(--au-line);
  vector-effect: non-scaling-stroke;
}
.au-chart-threshold {
  stroke: var(--au-warn);
  stroke-dasharray: 4 4;
  opacity: 0.6;
  vector-effect: non-scaling-stroke;
}
.au-chart-threshold.is-critical {
  stroke: var(--au-danger);
}
.au-chart-scale {
  position: absolute;
  left: 2px;
  font-size: 9.5px;
  color: var(--ui-text-quaternary);
  pointer-events: none;
}
.au-chart-scale.is-top {
  top: 2px;
}
.au-chart-scale.is-middle {
  top: calc(50% + 2px);
}
.au-chart-guide {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: var(--ui-text-tertiary);
  pointer-events: none;
}
.au-chart-reading {
  position: absolute;
  top: 6px;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-left: 8px;
  padding: 6px 9px;
  border: 1px solid var(--au-line);
  border-radius: 8px;
  background: var(--ui-bg-elevated, Canvas);
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.2);
  font-size: 11px;
  white-space: nowrap;
  pointer-events: none;
}
.au-chart-reading.is-left {
  margin-left: -8px;
  transform: translateX(-100%);
}
.au-chart-reading span {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--ui-text-secondary);
}
.au-chart-reading i {
  width: 8px;
  height: 8px;
  border-radius: 2px;
}
.au-chart-reading em {
  margin-left: auto;
  padding-left: 12px;
  font-style: normal;
  font-weight: 600;
  color: var(--ui-text-primary);
  font-variant-numeric: tabular-nums;
}
.au-chart-axis {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: var(--ui-text-quaternary);
  font-variant-numeric: tabular-nums;
}

/* Source cards */

.au-sources {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  align-items: start;
  gap: 12px;
}
.au-source.is-wide {
  grid-column: 1 / -1;
}
.au-source-head {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
}
.au-source-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background: var(--au-accent-soft);
  color: var(--ui-accent);
}
.au-source-name,
.au-source-lead {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.au-source-name {
  flex: 1;
}
.au-source-name b {
  font-weight: 600;
}
.au-source-name small,
.au-source-name b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.au-source-lead {
  flex: none;
  align-items: flex-end;
}
.au-source-lead b {
  font-size: 15px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}
.au-source-lead.is-warning b {
  color: var(--au-warn);
}
.au-source-lead.is-critical b {
  color: var(--au-danger);
}
.au .au-chevron {
  color: var(--ui-text-quaternary);
  transition: transform 0.15s;
}
.au-source.is-open .au-chevron {
  transform: rotate(90deg);
}
.au-meter {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.au-meter p {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
}
.au-meter p span:last-child {
  color: var(--ui-text-tertiary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.au-source-body,
.au-source-main,
.au-windows,
.au-source-body footer {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.au-source-body footer {
  gap: 6px;
}
.au-windows {
  padding-top: 12px;
  border-top: 1px solid var(--au-line);
}
.au-sections {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(440px, 100%), 1fr));
  align-items: start;
  gap: 12px 28px;
}
.au-source-foot {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: var(--ui-text-tertiary);
}
.au-daily {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.au-daily-reading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  color: var(--ui-text-tertiary);
  font-variant-numeric: tabular-nums;
}
.au-daily-reading b {
  font-weight: 600;
  color: var(--ui-text-primary);
}
.au-bars {
  display: flex;
  align-items: stretch;
  gap: 3px;
  height: 104px;
}
.au-bars i {
  flex: 1;
  display: flex;
  align-items: flex-end;
  border-radius: 3px;
}
.au-bars i:hover {
  background: var(--au-fill-strong);
}
.au-bars b {
  width: 100%;
  border-radius: 3px 3px 1px 1px;
  background: var(--ui-accent);
  opacity: 0.5;
  transition: height 0.4s ease-out;
}
.au-bars i.is-shown b {
  opacity: 1;
}

/* Settings */

.au-settings-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 16px 28px;
}
.au-settings fieldset,
.au-settings-columns > div {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.au-settings-columns > div {
  gap: 16px;
}
.au-settings legend {
  margin-bottom: 8px;
}
.au-toggle {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  font-size: 12.5px;
  cursor: pointer;
}
.au-toggle input {
  margin: 3px 0 0;
  accent-color: var(--ui-accent);
}
.au-toggle small {
  display: block;
}
.au-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12.5px;
}
.au-field input {
  width: 76px;
  height: 26px;
  padding: 0 8px;
  border: 1px solid var(--au-line);
  border-radius: 7px;
  background: none;
  font-size: 12px;
}

@container (max-width: 780px) {
  .au-columns {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .au-pill.is-live::before,
  .au-skeleton {
    animation: none;
  }
  .au-track-fill,
  .au-share i,
  .au-bars b {
    transition: none;
  }
}
`;import{Fragment as Nt,jsx as x,jsxs as G}from"react/jsx-runtime";var wt=[0,1,2];function kt({ctx:e,card:a,settings:t,now:n,onChange:r,children:i}){return G(Nt,{children:[a.message&&x(K,{tone:a.status==="error"?"error":"warning",children:a.message}),x("div",{className:"au-limits",children:a.meters.map(s=>x(Ze,{meter:s,settings:t,now:n},s.key))}),G("div",{className:"au-columns",children:[x(na,{card:a,windowKey:t.activityWindow,onWindow:s=>r({activityWindow:s})}),G("div",{className:"au-stack-column",children:[x(Ye,{ctx:e,meters:a.meters,settings:t,now:n,onRange:s=>r({historyHours:s})}),i]})]}),a.details.map(s=>x("p",{className:"au-faint",children:s},s))]})}function ma({ctx:e}){let a=da(_),t=da(ne),n=ie(e),r=ca(),[i,s]=yt(!1),c=n.data?.cards??[],u=c.filter(p=>p.status!=="unavailable"),o=u.find(p=>p.id==="claude"),g=u.filter(p=>p!==o),y=c.filter(p=>p.status==="unavailable"),H=p=>Ie(e,p),z=p=>e.os.openExternal(p),d=p=>t[p.id]??!!p.daily,w=p=>x(la,{card:p,open:d(p),settings:a,now:r,onToggle:()=>Q(e,{...t,[p.id]:!d(p)}),onOpenLink:z},p.id);return G("div",{className:"au",children:[x("style",{children:pa}),G("div",{className:"au-page",children:[x(Ge,{data:n.data,claude:o,failed:n.isError,fetching:n.isFetching,settingsOpen:i,onOpenLink:z,onRefresh:()=>oe(e),onToggleSettings:()=>s(!i)}),i&&x(ra,{ctx:e,settings:a,onChange:H,onClose:()=>s(!1)}),n.isError&&G(K,{tone:"error",children:["Usage could not be read: ",me(n.error)]}),n.isPending&&x("div",{className:"au-limits","aria-busy":"true",children:wt.map(p=>x("div",{className:"au-skeleton"},p))}),o&&x(kt,{ctx:e,card:o,settings:a,now:r,onChange:H,children:g.filter(p=>!p.daily).map(w)}),g.some(p=>!o||p.daily)&&x("div",{className:"au-sources",children:g.filter(p=>!o||p.daily).map(w)}),a.showUnavailable&&y.length>0&&x(ua,{cards:y}),n.data&&u.length===0&&x("p",{className:"au-empty",children:"No usage source is connected on this machine. Sign in to Claude Code, or add a provider in Hermes, and it shows up here."})]})]})}import{jsx as ga}from"react/jsx-runtime";var Et=12e4,Tt=8e3,xa=()=>ha.navigate(B);function Ct(e){async function a(){let t;try{t=await se(e)}catch{return}let n=_.get(),{alerts:r,announced:i}=_e(t.cards,n,e.storage.get("announced",{}));e.storage.set("announced",i);for(let{level:s,message:c}of r)ha.notify({kind:s==="critical"?"error":"warning",message:c}),n.osNotify&&e.os.notify({title:"Advanced Usage",body:c,onActivate:xa})}e.setTimeout(a,Tt),e.setInterval(a,Et)}var ce=(e,a,t,n)=>({id:e,area:St,data:{id:`${R}.${e}`,label:`Usage: ${a}`,keywords:["usage",...t],run:n}}),Yn={id:R,name:"Advanced Usage",description:"Plan limits, credits, tokens and cost across Claude, Hermes, Nous Portal, Codex and OpenRouter.",register(e){ze(e),e.registerMany([{id:"page",area:_t,data:{path:B},render:()=>ga(ma,{ctx:e})},{id:"nav",area:$t,data:{path:B,label:"Usage",codicon:"pulse"}},{id:"chip",area:"statusBar.right",order:125,render:()=>ga(We,{ctx:e})},ce("open","Open Advanced Usage",["limits","quota","credits","cost","claude","tokens"],xa),ce("refresh","Refresh now",["refresh","limits"],()=>oe(e)),ce("expand","Expand all source cards",["expand"],async()=>{let{cards:a}=await se(e);Q(e,Object.fromEntries(a.map(t=>[t.id,!0])))}),ce("collapse","Collapse all source cards",["collapse"],async()=>{let{cards:a}=await se(e);Q(e,Object.fromEntries(a.map(t=>[t.id,!1])))})]),Ct(e),e.onEvent("gateway.ready",()=>fa.invalidateQueries({queryKey:[R]})),e.onDispose(()=>fa.removeQueries({queryKey:[R]}))}};export{Yn as default};
