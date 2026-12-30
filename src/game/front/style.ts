/** Sizes follow the menu's own box, not the window: on a phone held upright the site turns the whole game on its side. */
export const FRONT_CSS = `
.fm{position:absolute;inset:0;overflow:hidden;container:fm/size;background:#1a0e0d;color:#fff6e9;font:500 16px/1.3 Kanit,system-ui,sans-serif;--ink:#1b0d12;--amber:#ffb52e;--mars:#e8492b;--racer:#ff5a45;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.fm *{box-sizing:border-box}
.fm [hidden]{display:none!important}
.fm h1,.fm h2,.fm h3,.fm p,.fm dl,.fm dd{margin:0}
.fm button{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer;touch-action:manipulation}
.fm button:focus-visible{outline:3px solid #fff;outline-offset:3px}
.fm-stage,.fm-photo{position:absolute;inset:0;opacity:0;transition:opacity .6s}
.fm.is-lit .fm-stage{opacity:1}
.fm[data-screen=track] .fm-stage{opacity:0}
.fm[data-screen=track] .fm-photo{opacity:1}
.fm-photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .55s}
.fm-photo img.on{opacity:1}
.fm-photo::after{content:'';position:absolute;inset:0;z-index:1;background:linear-gradient(90deg,#1b0d12d9,#1b0d1270 34%,#1b0d1200 62%),linear-gradient(0deg,#1b0d12f2,#1b0d1200 48%),linear-gradient(180deg,#1b0d12b0,#1b0d1200 24%)}
.fm>section{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;opacity:0;visibility:hidden;transition:opacity .25s,visibility 0s .25s;--px:max(clamp(16px,3.4cqw,56px),env(safe-area-inset-left),env(safe-area-inset-right));padding:max(clamp(10px,3.4cqh,32px),env(safe-area-inset-top)) var(--px) max(clamp(10px,3.6cqh,34px),env(safe-area-inset-bottom))}
.fm[data-screen=title] .fm-title,.fm[data-screen=racer] .fm-racer,.fm[data-screen=track] .fm-track{opacity:1;visibility:visible;transition:opacity .35s .1s}

/* one action per screen */
.fm .fm-go{flex:none;min-height:clamp(52px,14cqh,76px);padding:0 clamp(22px,3.4cqw,46px);background:var(--amber);color:var(--ink);font-weight:900;font-style:italic;font-size:clamp(20px,6cqh,32px);line-height:1;white-space:nowrap;clip-path:polygon(16px 0,100% 0,calc(100% - 16px) 100%,0 100%);transition:background .15s,transform .1s}
.fm .fm-go:hover{background:#ffca63}
.fm .fm-go:active{transform:scale(.97)}
.fm .fm-go:focus-visible{outline:none;background:#fff}

/* title */
.fm-title{cursor:pointer;background:linear-gradient(90deg,#1b0d12a8,#1b0d1200 55%)}
.fm-logo{margin-top:auto!important;font-style:italic;font-weight:900;line-height:.8;transform:rotate(-4deg);transform-origin:0 100%;filter:drop-shadow(0 .02em 0 #1b0d12)}
.fm-logo-a{display:block;font-size:min(30cqh,12.4cqw);letter-spacing:-.02em;text-transform:uppercase;color:#fff6e9;text-shadow:.012em .014em 0 var(--mars),.024em .028em 0 var(--mars),.036em .042em 0 var(--mars),.048em .056em 0 #7d1c12,.06em .07em 0 #7d1c12,.09em .1em .12em #1b0d12b0}
.fm-logo-b{display:inline-block;margin:.12em 0 0 .16em;padding:.13em .55em .17em .45em;font-size:min(10.8cqh,4.7cqw);line-height:1;background:var(--amber);color:var(--ink);clip-path:polygon(.28em 0,100% 0,calc(100% - .28em) 100%,0 100%)}
.fm-start{margin-top:clamp(18px,8cqh,64px)}
.fm .fm-title .fm-start{align-self:flex-start}
.fm-links{display:flex;flex-wrap:wrap;gap:0 clamp(16px,2.6cqw,34px);margin-top:auto;padding-top:8px}
.fm .fm-link{min-height:44px;font-size:clamp(14px,3.9cqh,18px);color:#ffe9d2;text-shadow:0 1px 4px #1b0d12}
.fm .fm-link:hover{color:var(--amber)}

/* shared bar */
.fm-head{display:flex;align-items:center;gap:clamp(12px,2cqw,28px);min-height:44px}
.fm-head h2{font-weight:700;font-style:italic;font-size:clamp(18px,5.6cqh,30px);text-shadow:0 1px 6px #1b0d12a0}
.fm .fm-back{min-height:44px;padding:0 18px 0 34px;position:relative;font-weight:600;font-size:clamp(15px,4cqh,18px);background:#1b0d12b8;clip-path:polygon(10px 0,100% 0,calc(100% - 10px) 100%,0 100%)}
.fm .fm-back::before{content:'';position:absolute;left:20px;top:50%;width:9px;height:9px;border:solid var(--amber);border-width:0 0 3px 3px;transform:translateY(-50%) rotate(45deg)}
.fm-foot{display:flex;align-items:flex-end;justify-content:space-between;gap:clamp(12px,2cqw,30px)}
.fm-name{font-weight:900;font-style:italic;line-height:.9;letter-spacing:-.03em;font-size:min(23cqh,11cqw);text-shadow:0 .02em .1em #1b0d1290}
.fm-line{font-size:clamp(15px,4.4cqh,22px);text-shadow:0 1px 5px #1b0d12}

/* racer */
.fm-racer{background:linear-gradient(90deg,#1b0d12c0,#1b0d1200 46%),linear-gradient(0deg,#1b0d12d9,#1b0d1200 36%)}
.fm-card{margin:auto 0;max-width:44cqw}
.fm-card .fm-name{color:var(--racer);transition:color .3s}
.fm-stats{display:grid;grid-template-columns:auto minmax(0,1fr);gap:clamp(3px,1.2cqh,9px) 14px;align-items:center;margin-top:clamp(6px,2.6cqh,20px)!important;max-width:clamp(230px,30cqw,380px);font-size:clamp(13px,3.7cqh,17px);line-height:1.1}
.fm-stats dd{display:flex;gap:4px}
.fm-stats i{flex:1;height:clamp(7px,2.1cqh,12px);background:#fff6e92b;transform:skewX(-22deg);transition:background .25s}
.fm-stats i.on{background:var(--racer)}
.fm-faces{display:flex;flex:1;min-width:0;gap:clamp(3px,.7cqw,9px);align-items:flex-end}
.fm .fm-face{position:relative;flex:1 1 0;min-width:0;max-width:104px;height:clamp(58px,19cqh,112px);overflow:hidden;background:#3a2426;clip-path:polygon(14% 0,100% 0,86% 100%,0 100%);transition:height .18s,background .18s}
.fm-face img{position:absolute;left:50%;bottom:0;height:94%;width:auto;max-width:none;transform:translateX(-50%);pointer-events:none}
.fm-face span{display:none}
.fm .fm-face:hover{background:color-mix(in srgb,var(--c) 45%,#3a2426)}
.fm .fm-face.on{background:var(--c);height:clamp(68px,23cqh,134px)}
.fm .fm-face:focus-visible{outline:none;box-shadow:inset 0 0 0 4px #fff}

/* track */
.fm-tabs{display:flex;gap:4px}
.fm .fm-tab{min-height:44px;padding:0 clamp(14px,1.8cqw,26px);font-weight:600;font-size:clamp(15px,4.2cqh,20px);background:#1b0d12b8;clip-path:polygon(10px 0,100% 0,calc(100% - 10px) 100%,0 100%)}
.fm .fm-tab.on{background:#fff6e9;color:var(--ink)}
.fm .fm-daily{margin-left:auto;min-height:44px;padding:0 20px;font-size:clamp(13px,3.7cqh,17px);background:#0f5f68;clip-path:polygon(10px 0,100% 0,calc(100% - 10px) 100%,0 100%)}
.fm .fm-daily:hover{background:#15808b}
.fm-info{margin:auto 0;max-width:60cqw}
.fm-best{margin-top:4px!important;font-size:clamp(13px,3.7cqh,17px);color:#ffd68a;text-shadow:0 1px 5px #1b0d12}
.fm-map{position:absolute;right:var(--px);top:50%;height:min(42cqh,30cqw);aspect-ratio:1;transform:translateY(-78%);overflow:visible;fill:none;stroke-linejoin:round;pointer-events:none}
.fm-map .u{stroke:#1b0d12b8;stroke-width:9}
.fm-map .l{stroke:#fff6e9;stroke-width:3.6;stroke-dasharray:1;animation:fm-draw .9s ease-out}
.fm-map circle{fill:var(--amber);stroke:var(--ink);stroke-width:1.6}
@keyframes fm-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
.fm-strip{position:relative;flex:1;min-width:0;display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:4px;margin:-4px;-webkit-mask:linear-gradient(90deg,#000 94%,#0000);mask:linear-gradient(90deg,#000 94%,#0000);overscroll-behavior:contain}
.fm-strip::-webkit-scrollbar{display:none}
.fm .fm-pic,.fm .fm-cup{position:relative;flex:none;height:clamp(66px,20cqh,116px);overflow:hidden;background:#3a2426}
.fm .fm-pic{aspect-ratio:1.6}
.fm .fm-cup{aspect-ratio:2.3;flex:1 0 auto}
.fm-pic img{width:100%;height:100%;object-fit:cover;display:block}
.fm-cup-pics{position:absolute;inset:0;display:flex}
.fm-cup-pics img{flex:1;min-width:0;height:100%;object-fit:cover}
.fm-cap{position:absolute;inset:auto 0 0;padding:16px 8px 4px;text-align:left;font-weight:600;font-size:clamp(13px,3.7cqh,17px);line-height:1.1;background:linear-gradient(#1b0d1200,#1b0d12e6)}
.fm .fm-pic.on,.fm .fm-cup.on{box-shadow:0 0 0 4px var(--amber)}
.fm .fm-pic.on .fm-cap,.fm .fm-cup.on .fm-cap{color:var(--amber)}
.fm-side{flex:none;display:grid;gap:8px}
.fm-opt{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:8px}
.fm-opt[hidden]{display:none}
.fm-opt>span{font:600 clamp(12px,3.2cqh,15px)/1 Kanit,system-ui,sans-serif;color:#fff6e9;text-shadow:0 1px 4px #000a}
.fm-ai{display:flex;background:#1b0d12b8}
.fm-ai button{flex:1;min-height:40px;padding:0 10px;font-size:clamp(13px,3.6cqh,16px)}
.fm-ai button.on{background:#fff6e9;color:var(--ink);font-weight:600}

@container fm (max-aspect-ratio:1/1){
 .fm-title{background:linear-gradient(180deg,#1b0d12a0,#1b0d1200 45%)}
 .fm-logo{margin-top:9cqh!important}.fm-logo-a{font-size:19.5cqw}.fm-logo-b{font-size:7.6cqw}
 .fm .fm-title .fm-start{align-self:center;margin-top:auto}.fm-links{margin-top:14px;justify-content:center}
 .fm-name{font-size:17cqw}
 .fm-card{margin:12px 0 auto;max-width:none}
 .fm-racer{background:linear-gradient(180deg,#1b0d12c0,#1b0d1200 50%),linear-gradient(0deg,#1b0d12e6,#1b0d1200 40%)}
 .fm-stats{max-width:none}
 .fm-foot{flex-direction:column;align-items:stretch}
 .fm-faces{flex-wrap:wrap;justify-content:center}
 .fm .fm-face,.fm .fm-face.on{flex:0 0 18%;height:19cqw}
 .fm-track .fm-head{flex-wrap:wrap}.fm .fm-daily{margin-left:0}
 .fm-info{margin:auto 0 16px;max-width:none}
 .fm-map{height:52cqw;top:38%;right:50%;transform:translate(50%,-50%)}
 .fm-strip{flex:none}
}
@container fm (min-height:560px) and (min-aspect-ratio:1/1){
 .fm-face span{display:block;position:absolute;inset:auto 0 0;padding:14px 0 3px;font-weight:600;font-size:14px;background:linear-gradient(#1b0d1200,#1b0d12d0)}
}
@media(prefers-reduced-motion:reduce){.fm *{transition:none!important;animation:none!important}}
`;
