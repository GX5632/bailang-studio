// Isolated failure-path test. No network requests or supplier credentials.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {fileURLToPath} from 'node:url';
const browser=await chromium.launch({channel:process.env.BAILANG_BROWSER||'msedge',args:['--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage(),calls=[];
 page.setDefaultTimeout(12000);
 const click=s=>page.locator(s).first().click();
 const first={scenes:[{start:1,place:'候车室',when:'日',space:'内',goal:'等车',turn:'听见广播',continuity:'站在入口',people:[{name:'小梁',detail:'乘客'}],props:[]}]};
 await page.addInitScript(()=>{window.showDirectoryPicker=()=>navigator.storage.getDirectory()});
 await page.route('**/*',route=>{
  if(route.request().url()==='http://localhost/desk')return route.fulfill({path:fileURLToPath(new URL('./百浪 · 导演片场.html',import.meta.url)),contentType:'text/html; charset=utf-8'});
  if(route.request().url()!=='https://api.deepseek.com/chat/completions')return route.abort();
  if(route.request().method()==='OPTIONS')return route.fulfill({headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
  const data=route.request().postDataJSON();
  calls.push(data);
  const ok=calls.length===1;
  return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{finish_reason:ok?'stop':'length',message:{content:ok?JSON.stringify(first):'{"idea":'}}]}});
 });
 await page.goto('http://localhost/desk#home');
 await click('#begin');await page.fill('#dramaName','输出中断检查');await click('[data-start=text]');
 await page.fill('#startingText','第1场 候车室 内 日\n△ 小梁听见广播。');await click('#nextStep');
 await click('#modelSettings');await click('#dsPreset');await page.fill('#apiKey','OFFLINE_ONLY');await click('#saveApi');
 await click('#pipeline');assert.equal(await page.inputValue('#flowLimit'),'32768');
 const original=await page.inputValue('#flowSource');
 for(const cap of [16384,32768,65536]){
  await page.selectOption('#flowLimit',String(cap));await click('#aiRun');
  await page.waitForSelector('#aiRun:enabled');
  const message=await page.innerText('#aiStatus');
  assert.match(message,new RegExp('截断.*'+cap));assert.match(message,cap<65536?/继续拆解/:/分集|按集/);
  assert.equal(await page.inputValue('#flowSource'),original);assert.equal(await page.isVisible('#applyBreakdown'),false)
 }
 assert.deepEqual(calls.map(r=>r.max_tokens),[16384,16384,32768,65536]);
 assert.ok(calls.every(r=>r.thinking.type==='enabled'));
 assert.deepEqual(calls[1].messages,calls[2].messages);assert.deepEqual(calls[2].messages,calls[3].messages);
 await click('#aiClose');
 await click('#modelSettings');await page.fill('#endpoint','https://example.invalid/v1');await click('#saveApi');
 await click('#pipeline');assert.equal(await page.locator('#flowLimit').count(),0);
 console.log('Offline output limit, retry, cache and provider isolation passed');
}finally{await browser.close()}
