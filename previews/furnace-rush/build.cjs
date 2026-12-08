'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (dir, file) => fs.readFileSync(path.join(dir, file), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const source = file => read(root, file);
const local = file => read(__dirname, file);
const manifest = JSON.parse(source('bundle-manifest.json'));

function replace(text, before, after) {
  if (text.split(before).length !== 2) throw new Error('Expected one V220 anchor: ' + before.slice(0, 125));
  return text.replace(before, () => after);
}

function patches(file, pairs) {
  return pairs.reduce((text, [before, after]) => replace(text, before, after), source(file));
}

const adapters = {
  'save-slots.js': [
    ["const prefix='alchemy-slot-v2-', activeKey='alchemy-active-slot-v1';",
      "const prefix='alchemy-furnace-trial-slot-v1-', activeKey='alchemy-furnace-trial-active-v1';"],
    ["  // Copy the old save once. Never remove the original or re-import over a reset slot.\n" +
      "  if(get(prefix+1)===null&&get('alchemy-slot-v1-1')===null){\n" +
      "    const legacy=get('alchemy-days-v1');\n" +
      "    if(legacy!==null){try{const data=JSON.parse(legacy);if(valid(data))put(prefix+1,JSON.stringify({version:1,data,updatedAt:null,preferences:{expanded:get('alchemy-onboarding-expanded-v53')==='true'}}));\n" +
      "      else error='旧进度暂不能读取，原始数据已保留。';}catch{error='旧进度暂不能读取，原始数据已保留。';}}\n" +
      "  }", ""],
    ["get(prefix+id)??get('alchemy-slot-v1-'+id)", "get(prefix+id)"],
  ],
  'economy.js': [['const EQUIP_SLOTS=3;', 'const EQUIP_SLOTS=8;']],
  'app.js': [
    ['  const campaignRules = window.AlchemyCampaign;', '  const campaignRules = window.AlchemyCampaign;\n  const trial = window.AlchemyFurnaceTrial;'],
    ['const SAVE_KEY = "alchemy-days-v1";', 'const SAVE_KEY = "alchemy-furnace-trial-progress-v1";'],
    ["      if (state.pill.ritualActive) beginRitual(true);\n      else if (state.pill.ritualSafe > 0 && (state.pill.ritualTotal || 0) > 0 && !state.pillEnded && !state.roundEnded && state.pill.turn < 100) {\n        startRitualRefines();\n      } else if (ritualDue()) beginRitual();",
      '      state.pill.ritualActive = false;'],
    ['      campaignRules.accept(campaign, campaign.orders[0].id);\n      state.orderId = campaign.activeId;\n      ORDER_TARGET = campaignRules.active(campaign).target;\n      MAX_PILLS = campaignRules.active(campaign).materials;',
      '      trial.initialize(campaign);\n      ORDER_TARGET = 0;\n      MAX_PILLS = 1;'],
    ['委托已接下，三包客料已领至药匣。', '今日丹料已领至药匣。'],
    ['委托药材已备齐，等待投药。', '免费丹料已备齐，等待投药。'],
    ["    const craft=window.AlchemyCrafts?.get(state.craftKind);", "    trial.gradePill(state.pill, campaign, state.trialPremium);\n    trial.restoreFrenzy(state.pill, campaign);\n    const craft=window.AlchemyCrafts?.get(state.craftKind);"],
    ['const base=BREAK_CURVE[Math.max(0,Math.min(30,Math.floor(turn)-1))];',
      'const base=BREAK_CURVE[Math.max(0,Math.min(30,Math.floor(turn)-1))]+(state?.pill?.trialRisk||0);'],
    ['safeRefines=state.pill.ritualSafe||0,safeRun=safeRefines>0;',
      'safeRefines=state.pill.ritualSafe||(!state.pillEnded&&getRitualCharge()>=RITUAL_CHARGE_TARGET?RITUAL_SAFE_STEPS:0),safeRun=safeRefines>0;'],
    ['    if (ritualDue()) beginRitual();', '    // This entry activates the charge on the next manual step.'],
    ['      state.busy = state.pill.ritualSafe > 0;', '      state.busy = false;'],
    ['      if (state.busy) scheduleRitualRefine();\n      else document.querySelector(\'.furnace-fire\')?.focus?.({preventScroll:true});',
      '      if (!state.pill.ritualSafe) document.querySelector(\'.furnace-fire\')?.focus?.({preventScroll:true});'],
    ['    telemetry?.record("refine_choice",', '    if (!trial.playing(campaign)) return false;\n    if (!state.pill.ritualSafe && getRitualCharge() >= RITUAL_CHARGE_TARGET) {\n      setRitualCharge(0);\n      state.pill.ritualSafe = state.pill.ritualTotal = RITUAL_SAFE_STEPS;\n    }\n    telemetry?.record("refine_choice",'],
    ['typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : document.body.classList?.contains("canvas-room") ? 100 : 280',
      'trial.resolveDelay'],
    ['    dom.pillVisual.classList.add("resolving");\n    render();',
      '    dom.pillVisual.classList.add("resolving");'],
    ['  function collectPill() {\n    if(window.AlchemyDialogue?.blocking)return false;',
      "  function collectPill() {\n    if(window.AlchemyDialogue?.blocking||!trial.playing(campaign))return false;\n    if(campaign.economy.pills.length>=trial.shelfLimit){window.AlchemyUX?.tell('留丹架已满，交贡或换令后再收丹。');return false;}"],
    ["if(kind==='reserveHerb'){nature=id;", "if(!trial.playing(campaign))return false;const ash=e.ashPool,buffer=e.nextRiskBuffer;if(kind==='reserveHerb'){nature=id;"],
    ['MAX_PILLS=1;state=createState();state.started=true;state.roundEnded=false;state.pillEnded=true;state.pillEndReason=\'waiting\';state.orderId=null;state.materialTier=',
      'MAX_PILLS=1;state=createState();e.ashPool=ash;e.nextRiskBuffer=buffer;state.started=true;state.roundEnded=false;state.pillEnded=true;state.pillEndReason=\'waiting\';state.orderId=null;state.materialTier='],
    ['  window.AlchemyGame = { merchantAction,', local('trial-app.inc.js') + '\n  window.AlchemyGame = { trialAction, merchantAction,'],
    ["  function economyAction(kind,id,nature='neutral'){", "  function economyAction(kind,id,nature='neutral'){\n    if(kind!=='reservePack'||campaign?.economy?.pills.length>=trial.shelfLimit)return false;"],
    ["if(!campaign||!state.started||campaign.phase!=='open')return fail('营业中才能回炉。');",
      "if(!trial.playing(campaign)||!state.started)return fail('仅在炼丹时可回炉。');"],
    ["    const id=state.pill.id;state.pillEnded=true;state.pillEndReason='collect';",
      "    trial.saveFrenzy(state.pill,campaign);\n    const id=state.pill.id;state.pillEnded=true;state.pillEndReason='collect';"],
    ['e.pills.splice(index,1);state.pill=pill;', 'e.pills.splice(index,1);trial.restoreFrenzy(pill,campaign);state.pill=pill;'],
  ],
  'alchemy-assets.js': [
    ['    const dialogue=window.AlchemyDialogue;\n    if(dialogue.pending)',
      "    window.AlchemyViewState.navigate('work',{internal:true,workMode:'furnace'});\n    window.dispatchEvent(new Event('alchemy:opening-finished'));\n  });\n  start.addEventListener('trial:legacy-opening',()=>{\n    const dialogue=window.AlchemyDialogue;\n    if(dialogue.pending)"],
  ],
  'scene2d.js': [
    ["localStorage.getItem('alchemy.sound')", "localStorage.getItem('alchemy.furnaceTrial.sound')"],
    ["localStorage.setItem('alchemy.sound',", "localStorage.setItem('alchemy.furnaceTrial.sound',"],
    ["const delay=matchMedia('(prefers-reduced-motion: reduce)').matches?0:500;",
      'const delay=window.AlchemyFurnaceTrial.fanDelay(game.snapshot());'],
    ["else if(kind==='tool'&&validDrop){window.AlchemyUX.clearInstruction();",
      "else if(kind==='tool'&&validDrop){if(!window.AlchemyFurnaceTrial.canFan())return;window.AlchemyUX.clearInstruction();"],
    ["if(!ready()||!live()||!furnace()||held||state.turn>=100)return false;",
      "if(!ready()||!live()||!furnace()||held||state.turn>=100||!window.AlchemyFurnaceTrial.canFan())return false;"],
    ["['普通药包','精选药包'].forEach((name,i)=>rows.push({name,count:e.stock[i],source:'储备药包',kind:'reservePack',id:i}));",
      "rows.push({name:'免费丹料',count:e.stock[0],source:'每日供料',kind:'reservePack',id:0});"],
    ["if(!names[k])return;", "if(!names[k]||['success','hold','damage'].includes(k))return;"],
    ["bad?'bad':good?'good':'neutral',1800);pulse", "bad?'bad':good?'good':'neutral',['big','explode'].includes(k)?300:1100);pulse"],
    ['符火护炉 · 自动连炼 ', '真火护炉 · '],
  ],
  'warm-cinnabar-ui.js': [
    ["localStorage?.getItem('alchemy-active-slot-v1')", "localStorage?.getItem('alchemy-furnace-trial-active-v1')"],
    ["localStorage.getItem('alchemy.reducedFeedback')", "localStorage.getItem('alchemy.furnaceTrial.reducedFeedback')"],
    ["localStorage.setItem('alchemy.reducedFeedback',", "localStorage.setItem('alchemy.furnaceTrial.reducedFeedback',"],
    ['勾选即生效', '购入即常驻'],
    ['data-stock-filter="products">成品', 'data-stock-filter="products">留丹'],
  ],
  'value-preview.js': [
    ["当前可售 <b>'+format(p.currentSale)+'</b> 钱", "收丹可交贡 <b>'+format(s.grossValue)+'</b> 药力"],
    ["('当前可售 '+format(p.currentSale)+' 钱')", "('可交贡 '+format(s.grossValue))"],
    ["('可售 '+format(p.currentSale)+'钱')", "('可交贡 '+format(s.grossValue))"],
  ],
  'world-ui.js': [
    ['符火护炉 · 自动连炼余', '真火免炸 · 剩余'],
    ['符火护炉 · 自动连炼剩余', '真火免炸 · 剩余'],
    ['符成化为 5 团护炉符火自动连炼 5 次', '下一次催炼开启 5 步免炸真火'],
    ['集满 9 枚后自动展开符纸，从金色笔尖起分三笔描完敕火符，', '集满 9 枚后，'],
    ['再手动催炼 1 次即展开画符，连炼 5 次不炸炉', '再炼 1 次攒满，下步开启五步真火'],
    ['集满 9 枚画符连炼 5 次不炸炉', '满 9 枚后下步开启五步真火'],
    ["row.removeAttribute('data-hit');", "if(id===lastOutcome)row.dataset.hit='true';else row.removeAttribute('data-hit');"],
    ["if(lastOutcome!=='explode')timer=setTimeout(()=>{lastOutcome=null;update();},1800);",
      "if(lastOutcome!=='explode')timer=setTimeout(()=>{lastOutcome=null;update();},350);"],
    ['点“收丹入匣”，再到丹匣选丹交付、出售或寄售。', '点“收丹”，在留丹架选丹交贡或换令。'],
    ['投入成功才扣料。每包客料预支24文。交单按全额药力计算，炸炉免赔。成丹交易先抵料款，寄售按抵扣后的售价加价。点“交丹”才累计本单药力，达标即结单。百转后必须收丹。',
      '每日报到发放三份免费丹料。交贡按全额药力并给铜钱，换令每颗给一枚。留丹可跨日或回炉。百转后可收丹锁定药力。'],
    ['<h3>铺契与采购</h3><p>邵四娘按第7、14、21、28天阶梯收取铺租（120、280、440、560文）。收工时可先付现有铜钱，欠额可在之后收工时补缴。第三周可从丹匣挑一颗药力至少120的丹交给药铺，按即时售价加20文；九转及以上改加120文，限购一颗。</p>',
      '<h3>丹贡与夜市</h3><p>敲铃结日。累计三次失贡封坊，完成第 21 日即守成。夜市每晚最多买一件法器，买到即常驻；铜钱可重刷或购买每日限售的特殊胚。</p>'],
  ],
  'furnace-view.js': [
    ["s.ritualActive?'trace':s.ritualRemaining?'sealed':''", "s.ritualRemaining?'frenzy':''"],
    ['收纳 <span>\'+list.length+\'</span>', "留丹架 <span>'+list.length+'/4</span>"],
    ["(list.length?'<div class=\"scene-pill-row\">'+list.map", "'<div class=\"scene-pill-row\">'+list.map"],
    [".join('')+'</div>':warm?'<p class=\"warm-stock-empty\">暂无成品</p>':''));}",
      ".join('')+'<span class=\"trial-empty-slot\" aria-hidden=\"true\"></span>'.repeat(Math.max(0,4-list.length))+'</div>');}"],
    ["const ok=kind==='submit'?game.submit(id):kind==='consign'?game.economyAction('consign',id):game.economyAction('sell',id);",
      "const ok=game.trialAction(kind==='submit'?'tribute':'exchange',id);"],
    ["showNotice(kind==='submit'?(s.commission?'已交丹 · '+Math.round(s.delivered)+' / '+s.target:'本单已结清'):kind==='consign'?'已寄售，等待回款':'已出售');",
      "showNotice(kind==='submit'?'已计入今日丹贡':'获得 1 枚法器令');"],
    ["+(q.ok?actionButton('submit',p.id,'交丹',disabled):'')+actionButton('sell',p.id,(p.materialAdvance?'抵料后出售 · ':'立即出售 · ')+E.saleValue(c,p)+' 铜钱',disabled)",
      "+actionButton('submit',p.id,'交贡 · '+E.grossValue(p),disabled)+actionButton('sell',p.id,'换令 · 1 枚',disabled)"],
    ["    +(!p.craftKind&&cq?.quote?actionButton('consign',p.id,'寄售',consignDisabled+(warm&&!cq.ok?' title=\"'+UX.esc(cq.reason||'')+'\"':'')):'')+'</div>'", "    +'</div>'"],
    ["  html(next,footer);next.hidden=!footer;", "  html(next,'');next.hidden=true;"],
  ],
};

const scripts = manifest.scripts.filter(file => file !== 'telemetry.js')
  .map(file => adapters[file]?.length ? patches(file, adapters[file]) : source(file));
scripts.unshift(local('trial-rules.js'));
scripts.push(local('trial-ui.js'));
const bundle = '// Generated by previews/furnace-rush/build.cjs\n' + scripts.join('\n;\n');
new Function(bundle);

let html = source('index.html');
html = replace(html, '<head>', '<head>\n    <base href="../../">');
html = replace(html, 'class="warm-cinnabar-experiment"', 'class="warm-cinnabar-experiment furnace-trial"');
html = replace(html, '<link rel="stylesheet" href="bundle.css?v=220" />',
  '<link rel="stylesheet" href="bundle.css?v=220" />\n    <link rel="stylesheet" href="previews/furnace-rush/trial.css" />');
html = replace(html, '<script src="bundle.js?v=220"></script>', '<script src="previews/furnace-rush/trial-bundle.js"></script>');
html = html.replace(/<title>[^<]*<\/title>/, '<title>九转丹坊 · 炉前丹贡实验</title>');

for (const [file, content] of [['index.html', html], ['trial-bundle.js', bundle]]) {
  if (process.argv.includes('--check')) {
    if (local(file) !== content) throw new Error('Experiment is out of date: ' + file);
  } else fs.writeFileSync(path.join(__dirname, file), content);
}
console.log('V220-based furnace trial ' + (process.argv.includes('--check') ? 'verified' : 'built'));
