/* NOVA v0.8.0 simulated Phone & Triage regression checks.
 * Run: node scripts/v08-checks.js NOVA_Service_Desk.html
 * Uses a stubbed DOM and deterministic simulated time. Not a real-browser visual test.
 */
const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../NOVA_Service_Desk.html'),'utf8');
const code=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert(code,'Application script missing');
const STORAGE='nova-helpdesk-v02';
function base(day=1,now=1796000000000){
 return {version:'0.7.0',startDate:'2026-11-25',day,page:'dashboard',selected:'INC-1001',tab:'chat',items:{},earned:{},history:[],extraCases:[],shiftHistory:[],clock:{remainingMs:1440000,manualPaused:false,autoPaused:false,lastTick:now,triggeredDays:[3]}};
}
function harness({saved=null,store=null,random=.95,clock=null}={}){
 const storage=store||new Map();
 const time=clock||{now:1796000000000};
 if(saved)storage.set(STORAGE,JSON.stringify(saved));
 const elems=new Map(),events={},windowEvents={};let tickCallback=null;
 const el=id=>{if(!elems.has(id))elems.set(id,{innerHTML:'',value:'',textContent:'',style:{},classList:{toggle(){},add(){},remove(){}},scrollTop:0,scrollHeight:0,click(){},files:[],checked:true});return elems.get(id)};
 const FakeDate=class extends Date{static now(){return time.now}};
 const FixedMath=Object.create(Math);FixedMath.random=()=>random;
 const context={
  document:{getElementById:el,querySelector:()=>el('nav'),addEventListener:(name,fn)=>events[name]=fn,hasFocus:()=>true,hidden:false},
  window:{addEventListener:(name,fn)=>windowEvents[name]=fn},
  localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},
  setInterval:fn=>{tickCallback=fn},setTimeout:()=>1,clearTimeout(){},confirm:()=>true,
  Date:FakeDate,Math:FixedMath,JSON,Blob,URL
 };
 vm.runInNewContext(code,context,{filename:'NOVA-v0.8.0.js',timeout:3000});
 return {
  storage,time,el,events,
  state:()=>JSON.parse(storage.get(STORAGE)),
  tick:ms=>{time.now+=ms;tickCallback()},
  click:dataset=>events.click({target:{closest:()=>({dataset})}}),
  input:(id,value)=>events.input({target:{id,value}}),
  change:(id,value)=>events.change({target:{id,value,checked:value}}),
  submit:id=>events.submit({target:{id},preventDefault(){}}),
  import:async data=>{
   const content=JSON.stringify(data);
   events.change({target:{id:'importfile',files:[{size:content.length,text:async()=>content}],value:''}});
   await Promise.resolve();await Promise.resolve();await Promise.resolve();
  }
 };
}
async function run(){
 const first=harness();
 assert.strictEqual(first.state().day,1);
 assert.strictEqual(Object.keys(first.state().items).length,3);
 first.click({ticket:'INC-1001'});first.click({tab:'chat'});first.click({chatask:'when'});
 assert.strictEqual(first.state().items['INC-1001'].firstResponse.channel,'czat');
 first.click({page:'mail'});first.click({mailTicket:'INC-1003'});
 first.el('mail-reply').value='Dzień dobry, zgłoszenie przyjęte. Sprawdzę synchronizację poczty i wrócę z informacją.';
 first.submit('mailform');
 assert.strictEqual(first.state().items['INC-1003'].firstResponse.channel,'e-mail');
 first.click({page:'work'});first.change('queue-status','unanswered');
 assert(first.el('ticketcount').textContent.startsWith('1 / 3'),'One day-one ticket needs initial contact');
 first.click({page:'dashboard'});
 assert(first.el('dashboardpage').innerHTML.includes('Bez 1. odpowiedzi'));
 assert(first.el('dashboardpage').innerHTML.includes('NOVA Phone'));
 console.log('PASS first response via chat/mail, unanswered filter and triage dashboard');
 const trainingCall=harness({saved:base(2),random:.95});
 trainingCall.tick(30000);
 assert.strictEqual(trainingCall.state().phone.plan.events.length,1,'Day two always offers a training phone call');
 assert.strictEqual(trainingCall.state().phone.plan.events[0].source,'regular');
 console.log('PASS guaranteed first training call on day two');

 const clock={now:1796000000000},rush=harness({saved:base(3,clock.now),random:.10,clock});
 rush.tick(110000);
 assert(rush.state().phone.plan,'Peak day must schedule a phone event');
 assert.strictEqual(rush.state().phone.plan.events[0].source,'rush');
 rush.tick(110000);rush.tick(110000);
 rush.tick(60000);
 rush.click({ticket:'INC-1002'});rush.click({tab:'chat'});
 const draft='Czy możemy potwierdzić, kiedy wystąpił problem z logowaniem?';
 rush.input('chatinput',draft);
 rush.tick(40000);
 assert.strictEqual(rush.state().items['INC-1002'].chatDraft,draft);
 assert(rush.el('ticketdetail').innerHTML.includes(draft),'Ringing phone must not erase a chat draft');
 let state=rush.state();
 assert.strictEqual(state.phone.calls.length,1);
 const id=state.phone.calls[0].id,ticketId=state.phone.calls[0].ticketId;
 assert.strictEqual(state.phone.calls[0].status,'ringing');
 assert(state.notifications.some(n=>n.callId===id));
 rush.click({clockToggle:'1'});
 const frozen=rush.state().clock.remainingMs;
 rush.tick(110000);
 assert.strictEqual(rush.state().clock.remainingMs,frozen);
 assert.strictEqual(rush.state().phone.calls[0].status,'ringing');
 rush.click({clockToggle:'1'});
 rush.tick(110000);
 assert.strictEqual(rush.state().phone.calls[0].status,'missed');
 rush.click({callView:id});
 assert(rush.el('phonepage').innerHTML.includes('Oddzwoń'));
 rush.click({callAccept:id});
 assert.strictEqual(rush.state().phone.calls[0].status,'active');
 assert.strictEqual(rush.state().phone.calls[0].callback,true);
 const note='Oddzwoniono do pracownika, potwierdzono problem z komputerem i uzgodniono dalszą diagnostykę.';
 rush.input('phone-note',note);
 assert.strictEqual(rush.state().phone.calls[0].noteDraft,note);
 rush.submit('phoneform');
 state=rush.state();
 assert.strictEqual(state.phone.calls[0].status,'completed');
 assert.strictEqual(state.phone.calls[0].note,note);
 assert.strictEqual(state.items[ticketId].firstResponse.channel,'telefon');
 assert(state.items[ticketId].actions.some(x=>x.includes('Telefon '+id)));
 console.log('PASS peak phone arrival, preserved chat draft, pause-safe timeout and ticket-linked callback');

 const count=state.phone.calls.length,sourceState=rush.state();
 const fresh=harness({store:rush.storage,random:.10,clock});
 assert.strictEqual(fresh.state().phone.calls.length,count);
 assert.strictEqual(fresh.state().phone.calls[0].status,'completed');
 fresh.tick(110000);
 assert.strictEqual(fresh.state().phone.calls.length,count,'Reload must not reissue the call');
 const imported=harness();
 await imported.import(sourceState);
 assert.strictEqual(imported.state().phone.calls.length,count);
 assert.strictEqual(imported.state().phone.calls[0].note,note);
 assert.strictEqual(imported.state().items[ticketId].firstResponse.channel,'telefon');
 assert.strictEqual(imported.state().items['INC-1002'].chatDraft,draft);
 assert(imported.state().notifications.some(n=>n.callId===id),'Call alert must survive JSON import');
 fresh.click({nextday:'1'});
 assert.strictEqual(fresh.state().shiftHistory.at(-1).callsHandled,1);
 assert.strictEqual(fresh.state().shiftHistory.at(-1).callsMissed,0);
 fresh.click({page:'progress'});
 assert(fresh.el('progresspage').innerHTML.includes('Tel.: 1 obsłużone / 0 nieodebrane'));
 console.log('PASS phone save/load, JSON import, no duplication and shift metrics');
 const clean=harness({saved:base(1)});
 assert.strictEqual(clean.state().phone.calls.length,0);
 console.log('PASS v0.7.0 save migration and initial state');
 console.log('ALL v0.8.0 PHONE & TRIAGE CHECKS PASSED');
}
run().catch(error=>{console.error(error);process.exitCode=1});
