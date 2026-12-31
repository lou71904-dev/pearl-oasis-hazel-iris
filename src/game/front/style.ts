/** Title, main menu, racer and track pages. Shared pieces are in kit.ts. */
export const FRONT_CSS = `
.fm{--racer:#ff5a45}
.fm-stage,.fm-photo,.fm-reel{position:absolute;inset:0;opacity:0}
.fm.is-lit .fm-stage{opacity:1;transition:opacity .5s}
.fm[data-screen=track] .fm-stage,.fm[data-screen=title] .fm-stage{opacity:0}
.fm[data-screen=track] .fm-photo,.fm[data-screen=title] .fm-reel{opacity:1}
.fm-photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .55s}
.fm-photo img.on{opacity:1}
.fm-photo::after{content:'';position:absolute;inset:0;z-index:1;background:linear-gradient(90deg,#160a30d0,#160a3060 40%,#160a3000 66%),linear-gradient(0deg,#160a30f2,#160a3000 50%),linear-gradient(180deg,#160a30a0,#160a3000 24%)}
.fm-reel video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.fm-reel::after{content:'';position:absolute;inset:0;background:radial-gradient(120% 90% at 50% 45%,#160a3000 45%,#160a30b0),linear-gradient(0deg,#160a30c0,#160a3000 34%)}
.fm>section{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;visibility:hidden;padding:var(--pt) var(--px) var(--pb)}
.fm[data-screen=title] .fm-title,.fm[data-screen=hub] .fm-hub,.fm[data-screen=racer] .fm-racer,.fm[data-screen=track] .fm-track,.fm[data-screen=garage] .fm-garage,.fm[data-screen=missions] .fm-missions{visibility:visible}

/* title */
.fm-title{cursor:pointer;align-items:center;justify-content:center}
.fm-logo{width:min(112cqh,66cqw);margin-bottom:9cqh!important;line-height:0}
.fm-logo img{width:100%;filter:drop-shadow(0 1.4cqh 2.6cqh #0008)}
.fm[data-screen=title] .fm-logo{animation:fm-slam .75s .15s cubic-bezier(.18,1.35,.4,1) both}
.fm[data-screen=title] .fm-logo img{animation:fm-float 4.4s 1s ease-in-out infinite alternate}
@keyframes fm-slam{0%{transform:scale(2.4) rotate(7deg);opacity:0}60%{opacity:1}}
@keyframes fm-float{from{transform:translateY(-.8cqh) rotate(-.5deg)}to{transform:translateY(1.1cqh) rotate(.6deg)}}
.fm .fm-press{position:absolute;bottom:max(7cqh,env(safe-area-inset-bottom));font:italic 900 clamp(24px,8.6cqh,54px)/1 Kanit,system-ui,sans-serif;min-height:48px;animation:fm-pulse 1.1s ease-in-out infinite alternate}
.fm .fm-press:focus-visible{outline:none;color:var(--gold)}
@keyframes fm-pulse{from{transform:scale(1);opacity:1}to{transform:scale(1.06);opacity:.72}}

/* main menu */
.fm-hub{gap:clamp(8px,2.6cqh,24px);background:linear-gradient(100deg,#160a30f0 0 38%,#160a3000 64%)}
.fm-top{display:flex;align-items:center;justify-content:space-between;gap:16px}
.fm-mark{height:clamp(48px,17cqh,128px);margin:-1cqh 0 -1cqh -4px}
.fm .fm-id{position:relative;isolation:isolate;display:flex;align-items:center;gap:12px;height:clamp(50px,14.5cqh,84px);padding:0 24px 0 6px;text-align:left}
.fm-id::before{content:'';position:absolute;inset:0;z-index:-1;border:4px solid var(--ink);border-radius:13px;transform:skewX(-10deg);background:linear-gradient(180deg,#5a3ac0,#331d86);box-shadow:inset 0 2px 0 #ffffff50,0 4px 0 var(--ink)}
.fm-id:hover::before{filter:brightness(1.15)}
.fm .fm-id:focus-visible{outline:3px solid #fff;outline-offset:4px}
.fm-id-face{position:relative;width:clamp(52px,15cqh,86px);height:124%;align-self:flex-end;overflow:hidden}
.fm-id-face img{position:absolute;bottom:4px;left:50%;height:100%;transform:translateX(-50%)}
.fm-id b{display:block;font-weight:900;font-style:italic;font-size:clamp(17px,5.4cqh,31px);line-height:1}
.fm-id small{font-size:clamp(12px,3.3cqh,17px);color:#d9ccff}
.fm-tiles{flex:1;min-height:0;width:min(64cqw,1040px);display:grid;grid-template:repeat(2,minmax(0,1fr))/1.12fr 1fr 1fr;gap:clamp(8px,2.4cqh,20px) clamp(10px,1.5cqw,24px)}
.fm-tiles[data-n="3"]{grid-template-columns:1.12fr 1fr}
.fm .fm-tile{position:relative;isolation:isolate;min-width:0;min-height:0;text-align:left;transition:transform .14s}
.fm-tile.main{grid-row:span 2}
.fm-tiles[data-n="4"]{grid-template-columns:1.12fr 1fr 1fr}
.fm-tiles[data-n="4"] .fm-tile.net{grid-column:span 2}
.fm-tiles[data-n="4"]:not(:has(.net)) .fm-tile:last-child{grid-column:span 2}
.fm-tile-bg{position:absolute;inset:0;z-index:-1;border:4px solid var(--ink);border-radius:18px;transform:skewX(-7deg);overflow:hidden;background:linear-gradient(155deg,var(--a),var(--b));box-shadow:0 6px 0 var(--ink),inset 0 3px 0 #ffffff70,inset 0 -6px 0 #0000002a}
.fm-tile-bg::before{content:'';position:absolute;inset:-40%;background:radial-gradient(circle,#fff 0 22%,#0000 24%) 0 0/20px 20px;opacity:.13;transform:rotate(-14deg)}
.fm-tile-bg::after{content:'';position:absolute;inset:0 auto 0 -60%;width:34%;background:linear-gradient(90deg,#fff0,#ffffff80,#fff0);transform:skewX(-18deg);animation:fm-shine 5s var(--d) ease-in-out infinite}
@keyframes fm-shine{0%,62%{left:-60%}88%,100%{left:140%}}
.fm-tile>img{position:absolute;right:2%;bottom:6%;height:104%;max-width:62%;object-fit:contain;object-position:100% 100%;filter:drop-shadow(0 6px 0 #160a3055);transition:transform .22s cubic-bezier(.2,1.6,.4,1)}
.fm-tile.main>img{right:0;left:0;bottom:20%;margin:auto;height:82%;max-width:94%;object-position:50% 100%}
.fm-crew{position:absolute;inset:6% 3% 5% 34%;display:flex;justify-content:flex-end;align-items:flex-end}
.fm-crew img{height:86%;min-width:0;margin-left:-9%;object-fit:contain;filter:drop-shadow(0 4px 0 #160a3055)}
.fm-crew img:nth-child(2){height:104%;z-index:1}
.fm-tile-words{position:absolute;left:clamp(14px,1.8cqw,30px);right:10px;bottom:clamp(9px,3cqh,24px);display:grid;gap:2px}
.fm-tile-words b{font-size:clamp(20px,min(7.4cqh,3.4cqw),48px)}
.fm-tile.main .fm-tile-words b{font-size:clamp(26px,min(10.5cqh,4.8cqw),68px)}
.fm-tile-words span{font-weight:600;font-size:clamp(12px,min(3.5cqh,1.7cqw),19px);line-height:1.15;text-shadow:0 1px 0 #160a30,0 0 8px #160a30a0;max-width:58%}
.fm-tile.main .fm-tile-words span{max-width:none}
.fm[data-screen=hub] .fm-tile{animation:fm-tile .5s calc(.18s + var(--d)) cubic-bezier(.2,1.25,.4,1) both}
@keyframes fm-tile{from{transform:translateX(-46cqw)}}
.fm-tile:hover,.fm-tile:focus-visible{transform:translateY(-3px) scale(1.015)}
.fm-tile:hover>img,.fm-tile:focus-visible>img{transform:scale(1.09) rotate(-3deg)}
.fm .fm-tile:focus-visible{outline:none}.fm-tile:focus-visible .fm-tile-bg{box-shadow:0 0 0 5px #fff}
.fm-tile:active{transform:scale(.98)}
.fm-low{display:flex;align-items:center;justify-content:space-between;gap:12px}
.fm-chips{display:flex;gap:clamp(8px,1.4cqw,22px)}
.fm .go-on::before{background:linear-gradient(180deg,#ff9a1f,#d6461f)}
.fm-links{display:flex;flex-wrap:wrap;gap:8px 12px}
.fm .fm-daily{position:relative;isolation:isolate;text-align:left;min-height:46px;padding:4px 24px 4px 18px;line-height:1.12}
.fm-daily::before{content:'';position:absolute;inset:0;z-index:-1;border:3px solid var(--ink);border-radius:11px;transform:skewX(-10deg);background:linear-gradient(180deg,#19c2b4,#0a7a8a);box-shadow:inset 0 2px 0 #ffffff60}
.fm-daily:hover::before{filter:brightness(1.12)}
.fm .fm-daily:focus-visible{outline:3px solid #fff;outline-offset:3px}
.fm-daily b{display:block;font-weight:800;font-style:italic;font-size:clamp(14px,4cqh,20px)}
.fm-daily span{font-size:clamp(12px,3.3cqh,17px)}

/* shared bar */
.fm-head{display:flex;align-items:center;gap:clamp(12px,2.2cqw,30px);min-height:44px}
.fm-head h2{font-size:clamp(20px,7cqh,42px)}
.fm .fm-back{padding-left:38px!important}
.fm-back::after{content:'';position:absolute;left:20px;top:50%;width:9px;height:9px;border:solid var(--gold);border-width:0 0 4px 4px;transform:translateY(-50%) rotate(45deg)}
.fm-foot{display:flex;align-items:flex-end;justify-content:space-between;gap:clamp(12px,2cqw,30px)}
.fm-name{font-size:min(23cqh,11cqw)}
.fm-line{position:relative;z-index:1;margin-top:.35em!important;font-weight:600;font-size:clamp(15px,4.4cqh,23px);text-shadow:0 2px 0 var(--ink),0 0 10px var(--ink)}

/* racer */
.fm-racer{background:linear-gradient(90deg,#160a30d0,#160a3000 48%),linear-gradient(0deg,#160a30e0,#160a3000 36%)}
.fm-card{margin:auto 0;max-width:46cqw}
.fm-card .fm-name{color:var(--racer);animation:fm-name .34s cubic-bezier(.2,1.4,.4,1) both}
@keyframes fm-name{from{transform:translateX(-24%) skewX(-16deg);opacity:0}}
.fm-stats{display:grid;grid-template-columns:auto minmax(0,1fr);gap:clamp(3px,1.3cqh,10px) 14px;align-items:center;margin-top:clamp(6px,2.4cqh,20px)!important;max-width:clamp(230px,32cqw,420px);font-weight:600;font-size:clamp(13px,3.7cqh,19px);line-height:1.1;text-shadow:0 1px 0 var(--ink)}
.fm-stats dd{display:flex;gap:4px}
.fm-stats i{flex:1;height:clamp(9px,2.8cqh,17px);border:2px solid var(--ink);border-radius:4px;background:#ffffff30;transform:skewX(-18deg);transition:background .2s}
.fm-stats i.on{background:linear-gradient(180deg,color-mix(in srgb,var(--racer) 55%,#fff),var(--racer) 60%)}
.fm-faces{display:flex;flex:1;min-width:0;gap:clamp(3px,.6cqw,9px);align-items:flex-end;padding-left:6px}
.fm .fm-face{position:relative;isolation:isolate;flex:1 1 0;min-width:0;max-width:112px;height:clamp(58px,19cqh,118px);transition:height .16s}
.fm-face::before{content:'';position:absolute;inset:0;z-index:-1;border:3px solid var(--ink);border-radius:10px;transform:skewX(-9deg);background:linear-gradient(180deg,color-mix(in srgb,var(--c) 62%,#2a1a66),#2a1a66);box-shadow:inset 0 2px 0 #ffffff40}
.fm-face img{position:absolute;left:50%;bottom:3px;height:96%;width:auto;max-width:none;transform:translateX(-50%);pointer-events:none;clip-path:inset(0 14% 0 14%)}
.fm-face span{display:none}
.fm .fm-face:hover::before{filter:brightness(1.2)}
.fm .fm-face.on{height:clamp(70px,24cqh,146px)}
.fm-face.on::before{background:linear-gradient(180deg,#fff,var(--c) 45%);box-shadow:0 0 0 3px #fff,0 5px 0 3px var(--ink)}
.fm .fm-face:focus-visible{outline:none}.fm-face:focus-visible::before{border-color:#fff}

/* track */
.fm-info{margin:auto 0;min-height:0;max-width:62cqw}
.fm-track.gp .fm-name{font-size:min(14.5cqh,8.4cqw);color:var(--gold)}
.fm-best{margin-top:4px!important;font-weight:600;font-size:clamp(14px,4cqh,20px);color:#ffe08a;text-shadow:0 2px 0 var(--ink)}
.fm-trio{display:flex;gap:clamp(8px,1.2cqw,18px);margin-top:clamp(6px,2.6cqh,22px)}
.fm-trio figure{position:relative;margin:0;flex:0 1 clamp(100px,min(31cqh,17cqw),260px);aspect-ratio:1.75;border:4px solid var(--ink);border-radius:12px;overflow:hidden;transform:skewX(-7deg);opacity:.72;transition:opacity .3s,transform .3s}
.fm-trio figure.on{opacity:1;box-shadow:0 0 0 3px var(--gold);transform:skewX(-7deg) translateY(-4px)}
.fm-trio img{position:absolute;inset:-2% -9%;width:118%;height:104%;object-fit:cover;transform:skewX(7deg)}
.fm-trio b{position:absolute;left:0;top:0;min-width:1.7em;padding:1px 6px 2px;text-align:center;background:var(--gold);color:var(--ink);font-weight:900;font-size:clamp(13px,3.8cqh,20px);line-height:1.25;border-bottom-right-radius:9px}
.fm-trio figcaption{position:absolute;inset:auto 0 0;padding:14px 10px 3px;font-weight:700;font-size:clamp(13px,3.6cqh,19px);line-height:1.15;background:linear-gradient(#160a3000,#160a30ee)}
.fm-map{position:absolute;right:var(--px);top:calc(var(--pt) + 4px);height:min(38cqh,27cqw);aspect-ratio:1;overflow:visible;fill:none;stroke-linejoin:round;pointer-events:none}
.fm-map .u{stroke:var(--ink);stroke-width:11}
.fm-map .l{stroke:#fff;stroke-width:4.6;stroke-dasharray:1;animation:fm-draw .9s ease-out}
.fm-map circle{fill:var(--gold);stroke:var(--ink);stroke-width:2}
@keyframes fm-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
.fm-strip{position:relative;flex:1;min-width:0;display:flex;gap:clamp(8px,1cqw,14px);overflow-x:auto;scrollbar-width:none;padding:8px 26px 8px 8px;margin:-8px 0 -8px -8px;-webkit-mask:linear-gradient(90deg,#000 94%,#0000);mask:linear-gradient(90deg,#000 94%,#0000);overscroll-behavior:contain}
.fm-strip::-webkit-scrollbar{display:none}
.fm .fm-pic,.fm .fm-cup{position:relative;flex:none;height:clamp(62px,20cqh,128px);overflow:hidden;border:4px solid var(--ink);border-radius:13px;transform:skewX(-7deg);transition:transform .14s}
.fm .fm-pic{aspect-ratio:1.55}
.fm-pic img{position:absolute;inset:0 -8%;width:116%;height:100%;object-fit:cover;transform:skewX(7deg)}
.fm .fm-cup{flex:1 0 clamp(112px,15cqw,210px);background:linear-gradient(160deg,#7a4ae0,#331d86)}
.fm-cup img{position:absolute;left:50%;top:5%;height:72%;transform:translateX(-50%) skewX(7deg);filter:brightness(0) opacity(.34)}
.fm-cup img[data-won="1"]{filter:none}.fm-cup img[data-won="2"]{filter:grayscale(1) brightness(1.35)}.fm-cup img[data-won="3"]{filter:sepia(.5) hue-rotate(-22deg) saturate(1.3) brightness(.86)}
.fm-cap{position:absolute;inset:auto 0 0;padding:14px 6px 3px;text-align:center;font-weight:700;font-size:clamp(13px,3.6cqh,18px);line-height:1.1;background:linear-gradient(#160a3000,#160a30e6)}
.fm .fm-pic.on,.fm .fm-cup.on{box-shadow:0 0 0 4px var(--gold);transform:skewX(-7deg) translateY(-3px)}
.fm .fm-cup.on{background:linear-gradient(160deg,#ffb52e,#e0400e)}
.fm .fm-pic.on .fm-cap,.fm .fm-cup.on .fm-cap{color:var(--gold)}
.fm .fm-pic:focus-visible,.fm .fm-cup:focus-visible{outline:3px solid #fff;outline-offset:2px}
.fm-side{flex:none;display:grid;gap:clamp(6px,1.8cqh,12px)}
.fm-opt{display:grid;grid-template-columns:3.6em 1fr;align-items:center;gap:8px;font-weight:700;font-size:clamp(13px,3.5cqh,17px)}
.fm-opt>span{text-shadow:0 1px 0 var(--ink),0 0 6px var(--ink)}
.fm-seg{position:relative;isolation:isolate;display:flex;padding:3px}
.fm-seg::before{content:'';position:absolute;inset:0;z-index:-1;border:3px solid var(--ink);border-radius:10px;transform:skewX(-10deg);background:#2a1a66}
.fm-seg button{position:relative;isolation:isolate;flex:1;min-height:clamp(33px,9.6cqh,44px);padding:0 12px;font-weight:700}
.fm-seg button.on{color:var(--ink)}
.fm-seg button.on::before{content:'';position:absolute;inset:2px;z-index:-1;border-radius:7px;transform:skewX(-10deg);background:linear-gradient(180deg,#fff3a8,#ffc21e)}
.fm-seg button:focus-visible{outline:2px solid #fff}

@container gx (max-aspect-ratio:1/1){
 .fm-logo{width:94cqw;margin-bottom:18cqh!important}.fm .fm-press{bottom:12cqh;font-size:9cqw}
 .fm-hub{background:linear-gradient(0deg,#160a30f5 0 52%,#160a3000 74%)}
 .fm-tiles{flex:none;margin-top:auto;width:100%;height:37cqh;grid-template:1.25fr 1fr 1fr/1fr 1fr}
 .fm-tiles[data-n="3"]{grid-template:1.2fr 1fr/1fr 1fr}.fm-tiles[data-n="4"]{grid-template:1.2fr 1fr 1fr/1fr 1fr}
 .fm-tile.main{grid-row:auto;grid-column:span 2}
 .fm-tile.main>img{left:auto;right:4%;bottom:6%;margin:0;height:104%;max-width:48%}
 .fm-tile-words b{font-size:6cqw}.fm-tile.main .fm-tile-words b{font-size:10cqw}.fm-tile-words span{font-size:3.5cqw}
 .fm-chips>*{flex:1 1 0;min-width:0;padding:4px 12px!important}.fm-chips span{font-size:3.1cqw}.fm-chips b{font-size:3.7cqw}.fm-mark{height:18cqw}.fm-low{flex-direction:column;align-items:stretch}.fm-links{justify-content:center}
 .fm-name,.fm-track.gp .fm-name{font-size:14cqw}
 .fm-card{margin:12px 0 auto;max-width:none}
 .fm-racer{background:linear-gradient(180deg,#160a30d0,#160a3000 50%),linear-gradient(0deg,#160a30f0,#160a3000 40%)}
 .fm-stats{max-width:none}
 .fm-foot{flex-direction:column;align-items:stretch}
 .fm-faces{flex-wrap:wrap;justify-content:center;gap:8px}
 .fm .fm-face,.fm .fm-face.on{flex:0 0 17%;height:19cqw}
 .fm-info{margin:auto 0 16px;max-width:none}
 .fm-map{height:56cqw;top:26%;right:50%;transform:translate(50%,-50%)}
 .fm-strip{flex:none}
}
@container gx (min-height:600px) and (min-aspect-ratio:1/1){
 .fm-face span{display:block;position:absolute;inset:auto 2px 2px;padding:13px 0 2px;text-align:center;font-weight:700;font-size:14px;border-radius:8px;background:linear-gradient(#160a3000,#160a30e0)}
}
`;
