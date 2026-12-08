const fs = require('fs');
const path = require('path');

const root = __dirname;
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const checks = [
  ['事件载荷包含法器归因与归元节点', /toolTriggers:readToolTriggers/.test(read('app.js')) && /yuanNodes/.test(read('app.js')) && /crossedGoal/.test(read('app.js'))],
  ['收丹事件包含纳息珠与回纹托归因', /collectTriggers\.push\(\{toolId:'breath_pearl'/.test(read('app.js')) && /collectTriggers\.push\(\{toolId:'pattern_tray'/.test(read('app.js'))],
  ['概率落点保留 1200ms', /timer=setTimeout\(\(\)=>\{lastOutcome=null;update\(\);\},1200\)/.test(read('world-ui.js'))],
  ['炉前常驻法器与余火状态条存在', /furnace-equipped-strip/.test(read('furnace-view.js')) && /furnace-yuan-strip/.test(read('furnace-view.js'))],
  ['法器错峰间隔为 110ms', /activate\(index\+1\),110/.test(read('furnace-view.js'))],
  ['音频噪声使用确定性波形', !/noise=audio\.createBuffer[\s\S]*?Math\.random/.test(read('scene2d.js').slice(0, 9000))],
  ['高转丹体使用独立视觉直径', /const visualDiameter = mobile \? Math\.min\(54/.test(read('furnace-view.js')) && /const diameter=\(furnace\(\)&&!pill\.pillEnded\?objects\.pill\.visualDiameter/.test(read('scene2d.js'))],
  ['炉火按基础炸炉率分层', /baseExplosion=Number\(window\.AlchemyGame\.refinementProbabilities/.test(read('warm-cinnabar-ui.js')) && /data-risk-tier/.test(read('warm-cinnabar-ui.css'))],
  ['敕火符进入手动符火冲刺', /ritualPrimed/.test(read('app.js')) && /ritualManual/.test(read('app.js')) && /state\.ritualPrimed\|\|state\.ritualRemaining>0/.test(read('scene2d.js'))],
  ['交单售丹落袋盖印', /receipt-red-seal/.test(read('scene2d.js')) && /inventory-action/.test(read('scene2d.js')) && /coin-drop/.test(read('warm-cinnabar-ui.css'))],
  ['法器扩容至六槽', /const EQUIP_SLOTS=6/.test(read('economy.js')) && /Array\(6\)\.fill\(null\)/.test(read('world-ui.js'))],
  ['法器生效有明显亮灯反馈', /furnace-active-banner/.test(read('furnace-view.js')) && /tool-active-burst/.test(read('warm-cinnabar-ui.css'))],
  ['温暖金石概率落点样式存在', /data-hit=true/.test(read('warm-cinnabar-ui.css'))]
];
const failed = checks.filter(([, ok]) => !ok);
for (const [label, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
if (failed.length) process.exitCode = 1;
