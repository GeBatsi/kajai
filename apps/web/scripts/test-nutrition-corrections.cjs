/* eslint-disable @typescript-eslint/no-require-imports -- Matches the repository's Node/TypeScript test harness. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Module = require('node:module')
const { test } = require('node:test')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

function load(relative, overrides = {}) {
  const filename = path.resolve(__dirname, '../src', relative)
  const loaded = new Module(filename, module)
  loaded.filename = filename
  loaded.paths = Module._nodeModulePaths(path.dirname(filename))
  const original = loaded.require.bind(loaded)
  loaded.require = (name) => Object.hasOwn(overrides, name) ? overrides[name] : original(name)
  loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText, filename)
  return loaded.exports
}
const permissions = load('lib/admin-permissions.ts')
const baseApi = load('lib/api.ts')
const apiModule = load('lib/nutrition-corrections-api.ts', { './api': baseApi })
const user = { id: 'target', email: 'target@example.com', name: 'Teszt Elek', image: null, role: 'USER', bannedAt: null, banReason: null, isVerified: false, createdAt: '2026-11-18T12:00:00Z', updatedAt: '2026-11-18T12:00:00Z' }
const session = (role = 'ADMIN', isBanned = false) => ({ user: { id: 'actor', name: 'Admin', email: 'admin@example.com', role, isBanned } })
const failure = (status, message) => ({ isAxiosError: true, response: { status, data: message ? { message } : {} } })
const flush = () => new Promise((resolve) => setImmediate(resolve))
const link = { __esModule: true, default: ({ children, ...props }) => React.createElement('a', props, children) }
const ui = Object.fromEntries(['Button', 'Card', 'Input', 'Select', 'Textarea', 'Label', 'Badge', 'Dialog', 'DialogContent', 'DialogHeader', 'DialogFooter', 'DialogTitle', 'DialogDescription'].map((name) => {
  const tag = { Button: 'button', Input: 'input', Select: 'select', Textarea: 'textarea', Label: 'label', Badge: 'span', DialogTitle: 'h2', DialogDescription: 'p' }[name] || 'div'
  const component = ({ children, ...props }) => {
    const safe = Object.fromEntries(Object.entries(props).filter(([key]) => !['variant', 'size', 'asChild', 'open', 'onOpenChange', 'onCloseAutoFocus', 'onEscapeKeyDown', 'onPointerDownOutside', 'returnFocus'].includes(key)))
    return React.createElement(tag, safe, children)
  }
  component.displayName = name
  return [name, component]
}))

// A small controlled hook host lets Node exercise the real component handlers.
// React Query, routing and I/O are doubles here; browser QA uses the real hooks/UI.
function hooks() {
  let index = 0
  const slots = []
  let effects = []
  return {
    react: { ...React,
      useState(initial) { const i = index++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], (next) => { slots[i] = typeof next === 'function' ? next(slots[i]) : next }] },
      useRef(initial) { const i = index++; return slots[i] ?? (slots[i] = { current: initial }) },
      useEffect(fn, deps) { const i = index++; const old = slots[i]; if (!old || deps.some((v, n) => !Object.is(v, old.deps[n]))) { old?.cleanup?.(); slots[i] = { deps }; effects.push(() => { slots[i].cleanup = fn() }) } },
    },
    render(component, props) { index = 0; effects = []; const result = component(props); effects.forEach((fn) => fn()); return result },
    dispose() { slots.forEach((slot) => slot?.cleanup?.()) },
  }
}
function* elements(node) {
  if (Array.isArray(node)) { for (const child of node) yield* elements(child); return }
  if (!React.isValidElement(node)) return
  yield node
  yield* elements(node.props.children)
  if (node.props.action) yield* elements(node.props.action)
}
function text(node) {
  if (Array.isArray(node)) return node.map(text).join(' ')
  if (React.isValidElement(node)) return text(node.props.children)
  return typeof node === 'string' || typeof node === 'number' ? String(node) : ''
}
const find = (tree, predicate) => { const result = [...elements(tree)].find(predicate); assert.ok(result, 'Expected element not found'); return result }
const field = (tree, id) => find(tree, (e) => e.props.id === id)
const button = (tree, label) => find(tree, (e) => e.type === ui.Button && text(e) === label)
const change = (element, value) => element.props.onChange({ target: { value } })


const nutrition=load('lib/correction-nutrition.ts')
const foodFields=load('components/foods/food-fields.ts')
const allergensModule=load('lib/correction-allergens.ts', {'../components/foods/food-fields':foodFields,'./correction-nutrition':nutrition})
const food={id:'food',name:'Csirkemell',category:'Hús',type:'BASIC',nutrition:{energyKcal:180,protein:29,carbs:10,sugar:2,fat:5,saturatedFat:1,per:100,unit:'g'},updatedAt:'2026-11-23T10:00:00Z'}
const row={id:'correction',foodItemId:'food',foodItem:{id:'food',name:food.name},submittedById:'user',submittedBy:{id:'user',name:'Beküldő'},reason:'Forrás',status:'PENDING',originalNutrition:food.nutrition,proposedNutrition:{...food.nutrition,protein:31},currentFood:food,canApprove:true,isStale:false,approvalBlockedReason:null,submittedAt:food.updatedAt,reviewedAt:null,rejectionReason:null}
for(const role of ['USER','MODERATOR','ADMIN','GUEST','UNKNOWN'])for(const mod of [false,true])test('permission '+role+' moderator='+mod,()=>assert.equal(nutrition.correctionAccess({id:'actor',role},mod),mod?['ADMIN','MODERATOR'].includes(role):['ADMIN','MODERATOR','USER'].includes(role)))
test('missing or banned identity is denied',()=>{assert.equal(nutrition.correctionAccess(null),false);assert.equal(nutrition.correctionAccess({id:'',role:'ADMIN'}),false);assert.equal(nutrition.correctionAccess({id:'a',role:'ADMIN',isBanned:true}),false)})
test('legacy normalization retains canonical precedence and rejects unknown metadata',()=>{assert.deepEqual(nutrition.normalizeNutrition({kcal:180,proteinG:29,protein:0,carbsG:10,fatG:5}),{energyKcal:180,protein:0,carbs:10,fat:5});assert.throws(()=>nutrition.normalizeNutrition({source:'unknown'}));assert.throws(()=>nutrition.normalizeNutrition([]))})
test('zero, missing and null remain distinct in displays; numeric equivalent input is unchanged',()=>{assert.equal(nutrition.nutritionDisplay({},'protein'),'Nincs adat');assert.equal(nutrition.nutritionDisplay({protein:null},'protein'),'Ismeretlen');assert.equal(nutrition.nutritionDisplay({protein:0},'protein'),'0 g');assert.throws(()=>nutrition.buildCorrection(food.nutrition,{...nutrition.draftValues(food.nutrition),protein:'29.00'},'forrás'))})
test('only changed fields are sent and null/zero are retained',()=>{const d=nutrition.draftValues(food.nutrition);d.protein='31';d.fat='0';d.saturatedFat='0';const v=nutrition.buildCorrection(food.nutrition,d,' forrás ');assert.deepEqual(v.patch,{protein:31,fat:0,saturatedFat:0});assert.equal(v.reason,'forrás');d.fat='';assert.equal(nutrition.buildCorrection(food.nutrition,d,'x').patch.fat,null)})
for(const [key,value] of [['protein','-1'],['protein','Infinity'],['energyKcal','901'],['fat','101'],['sugar','11'],['saturatedFat','6'],['protein','99'],['protein','NaN']])test('reject invalid merged '+key+'='+value,()=>{const d={...nutrition.draftValues(food.nutrition),[key]:value};assert.throws(()=>nutrition.buildCorrection(food.nutrition,d,'x'))})
for(const reason of ['','  ','x'.repeat(1001)])test('reason rejects length '+reason.length,()=>assert.throws(()=>nutrition.buildCorrection(food.nutrition,{...nutrition.draftValues(food.nutrition),protein:'31'},reason)))
for(const status of [400,401,403,404,409,429,500])test('error status '+status,()=>assert.ok(apiModule.correctionError(failure(status)).length>12))
test('API routes, cookies, patch payloads and empty approve body match the backend',async()=>{const calls=[];baseApi.apiClient.defaults.adapter=async config=>{calls.push(config);return{data:row,status:200,headers:{},config}};const a=apiModule.correctionsApi;const f={status:'PENDING',page:1,limit:20};await a.search('csirke');await a.food('a/b');await a.submit('food',{protein:31},' x ');await a.mine(f);await a.list(f);await a.detail('a/b');await a.approve('c');await a.reject('c',' x ');assert.deepEqual(calls.map(c=>c.url),['/foods','/foods/a%2Fb','/foods/food/nutrition-corrections','/nutrition-corrections/mine','/moderation/nutrition-corrections','/moderation/nutrition-corrections/a%2Fb','/moderation/nutrition-corrections/c/approve','/moderation/nutrition-corrections/c/reject']);assert.deepEqual(JSON.parse(calls[2].data),{nutrition:{protein:31},reason:'x'});assert.deepEqual(JSON.parse(calls[6].data),{});assert.ok(calls.every(c=>c.withCredentials&&!c.headers.get('x-user-id')))})
function view(){const h=hooks(),records=[];let current={user:{id:'actor',role:'MODERATOR'}};let q={data:{data:[row],meta:{page:1,total:1,totalPages:1}},isPending:false,isError:false};const mutation={pending:false,error:null,reset(){this.error=null},async run(fn){try{return await fn()}catch(e){this.error=e}}};const cache={invalidateQueries:async x=>records.push(['invalidate',x]),setQueryData:(...args)=>records.push(['set',...args]),cancelQueries:async x=>records.push(['cancel',x]),removeQueries:x=>records.push(['remove',x])};const simple=()=>null;const shared={useCorrectionSession:mod=>({actorId:current?.user.id??'',allowed:nutrition.correctionAccess(current?.user,mod),data:current}),useCorrectionAction:()=>mutation,useDebounced:x=>x,ErrorPanel:simple,Loading:simple,StatusBadge:simple,statusLabels:{PENDING:'Függőben',APPROVED:'Jóváhagyva',REJECTED:'Elutasítva'},date:x=>x};const api=Object.fromEntries(['submit','approve','reject'].map(k=>[k,async(...args)=>{records.push([k,...args]);return{...row,status:k==='approve'?'APPROVED':k==='reject'?'REJECTED':'PENDING'}}]));const deps={react:h.react,'@kajai/ui':ui,'next/link':link,'@/lib/correction-nutrition':nutrition,'@/lib/nutrition-corrections-api':{...apiModule,correctionsApi:api},'./shared':shared,'./comparison':{Comparison:simple},'@/lib/correction-allergens':allergensModule,'./allergen-comparison':{AllergenComparison:simple,CorrectionComparison:simple,KindBadge:simple},'@tanstack/react-query':{useQueryClient:()=>cache,useQuery:options=>{records.push(['query',options]);return{...q,refetch:()=>records.push(['refetch'])}}}};return{h,records,api,mutation,cache,deps,setSession:s=>current=s,setQuery:s=>q=s,component:(file,name)=>load('components/nutrition-corrections/'+file+'.tsx',deps)[name]}}
for(const moderator of [false,true])test('list paging/filter keys scoped to actor, default status '+moderator,()=>{const v=view();const C=v.component('list','CorrectionList');let t=v.h.render(C,{moderator});let f=v.records.find(r=>r[0]==='query')[1].queryKey.at(-1);assert.equal(f.status,moderator?'PENDING':'');assert.equal(f.limit,20);change(field(t,'correction-status'),'REJECTED');v.h.render(C,{moderator});f=v.records.filter(r=>r[0]==='query').at(-1)[1].queryKey.at(-1);assert.equal(f.status,'REJECTED');assert.equal(f.page,1)})
for(const s of [null,{user:{id:'a',role:'GUEST'}},{user:{id:'a',role:'ADMIN',isBanned:true}}])test('unauthorized list issues no enabled query '+JSON.stringify(s),()=>{const v=view();v.setSession(s);const t=v.h.render(v.component('list','CorrectionList'),{});assert.equal(t,null);assert.equal(v.records[0][1].enabled,false)})
test('submission loads values, previews only changes, and invalidates on server success',async()=>{const v=view();const C=v.component('submission','CorrectionForm');let t=v.h.render(C,{food});assert.equal(field(t,'nutrient-protein').props.value,'29');change(field(t,'nutrient-protein'),'31');change(field(t,'submission-reason'),' forrás ');t=v.h.render(C,{food});find(t,e=>e.type==='form').props.onSubmit({preventDefault(){}});t=v.h.render(C,{food});await button(t,'Javaslat beküldése').props.onClick();assert.deepEqual(v.records.find(r=>r[0]==='submit'),['submit','food',{protein:31},'forrás']);assert.ok(v.records.some(r=>r[0]==='invalidate'));assert.ok(text(v.h.render(C,{food})).includes('szerver rögzítette'))})
test('refetch preserves draft and blocks stale submit until explicit reload',()=>{const v=view();const C=v.component('submission','CorrectionForm');let t=v.h.render(C,{food});change(field(t,'nutrient-protein'),'31');t=v.h.render(C,{food:{...food,updatedAt:'2027-01-01'}});assert.equal(field(t,'nutrient-protein').props.value,'31');assert.equal(button(t,'Változások előnézete').props.disabled,true);assert.ok(text(t).includes('szerkesztésed megmaradt'))})
for(const status of [409,429])test('failed submission preserves inputs '+status,async()=>{const v=view();v.api.submit=async()=>{throw failure(status)};const C=v.component('submission','CorrectionForm');let t=v.h.render(C,{food});change(field(t,'nutrient-protein'),'31');change(field(t,'submission-reason'),'x');t=v.h.render(C,{food});find(t,e=>e.type==='form').props.onSubmit({preventDefault(){}});t=v.h.render(C,{food});await button(t,'Javaslat beküldése').props.onClick();t=v.h.render(C,{food});assert.equal(field(t,'nutrient-protein').props.value,'31');assert.equal(v.mutation.error.response.status,status);assert.ok(!v.records.some(r=>r[0]==='invalidate'))})
for(const stale of [false,true])test('stale/deleted pending remains rejectable, own decisions disabled '+stale,()=>{const v=view();const C=v.component('detail','DecisionContent');let t=v.h.render(C,{detail:{...row,isStale:stale,canApprove:!stale},refresh(){}});assert.equal(button(t,'Elutasítás').props.disabled,false);assert.equal(button(t,'Jóváhagyás').props.disabled,stale);t=v.h.render(C,{detail:{...row,submittedById:'actor',canApprove:false},refresh(){}});assert.equal(button(t,'Elutasítás').props.disabled,true)})
for(const kind of ['approve','reject'])test('decision confirmation trims reason, blocks stale and requires shared Dialog '+kind,()=>{const v=view();const C=v.component('detail','DecisionDialog');const calls=[];const props={detail:row,kind,pending:false,error:null,stale:false,onClose(){},refresh(){},confirm:async x=>calls.push(x),returnFocus(){}};let t=v.h.render(C,props);assert.equal(t.type,ui.Dialog);if(kind==='reject'){assert.equal(button(t,'Elutasítás megerősítése').props.disabled,true);change(field(t,'rejection-reason'),' indok ');t=v.h.render(C,props)}button(t,kind==='approve'?'Jóváhagyás megerősítése':'Elutasítás megerősítése').props.onClick();assert.equal(calls.length,1);t=v.h.render(C,{...props,stale:true});assert.equal(button(t,kind==='approve'?'Jóváhagyás megerősítése':'Elutasítás megerősítése').props.disabled,true)})
test('real action hook blocks duplicates and late success after logout',async()=>{const h=hooks();let current={user:{id:'actor',role:'MODERATOR'}};let resolve;let starts=0;const shared=load('components/nutrition-corrections/shared.tsx',{react:h.react,'next-auth/react':{useSession:()=>({data:current,status:current?'authenticated':'unauthenticated',update:async()=>{}})},'@kajai/ui':ui,'next/link':link,'@/components/layout/Header':{default:()=>null},'@/lib/correction-nutrition':nutrition,'@/lib/nutrition-corrections-api':apiModule,'@tanstack/react-query':{useMutation:options=>{assert.equal(options.retry,false);return{isPending:false,error:null,reset(){},mutateAsync:fn=>{starts++;return fn()}}}}});let a=h.render(shared.useCorrectionAction,true);const first=a.run(()=>new Promise(r=>resolve=r));assert.equal(await a.run(async()=>row),undefined);assert.equal(starts,1);current=null;h.render(shared.useCorrectionAction,true);resolve(row);assert.equal(await first,undefined)})

for(const [role,mod,expected] of [['USER',false,'ok'],['USER',true,'/'],['MODERATOR',true,'ok'],['ADMIN',true,'ok'],['GUEST',false,'/'],[null,false,'/login'],['BANNED',false,'/login']])test('server route '+role+' mod='+mod,async()=>{const guard=load('lib/correction-route.ts',{'next-auth':{getServerSession:async()=>role?{user:{id:'actor',role:role==='BANNED'?'ADMIN':role,isBanned:role==='BANNED'}}:null},'next/navigation':{redirect:to=>{throw Object.assign(Error('redirect'),{to})}},'./auth':{getAuthOptions:async()=>({})},'./correction-nutrition':nutrition});if(expected==='ok')await guard.requireCorrectionSession(mod);else await assert.rejects(guard.requireCorrectionSession(mod),e=>e.to===expected)})
test('debounce waits 300ms and cancels previous value',t=>{t.mock.timers.enable({apis:['setTimeout']});const h=hooks();const shared=load('components/nutrition-corrections/shared.tsx',{react:h.react,'next-auth/react':{},'@kajai/ui':ui,'next/link':link,'@/components/layout/Header':{default:()=>null},'@/lib/correction-nutrition':nutrition,'@/lib/nutrition-corrections-api':apiModule,'@tanstack/react-query':{}});assert.equal(h.render(shared.useDebounced,'a'),'a');h.render(shared.useDebounced,'b');t.mock.timers.tick(299);assert.equal(h.render(shared.useDebounced,'b'),'a');t.mock.timers.tick(1);assert.equal(h.render(shared.useDebounced,'b'),'b');h.dispose()})
for(const kind of ['approve','reject'])test('confirmed '+kind+' invalidates cache only after backend success',async()=>{const v=view();const C=v.component('detail','DecisionContent');let t=v.h.render(C,{detail:row,refresh(){}});button(t,kind==='approve'?'Jóváhagyás':'Elutasítás').props.onClick({currentTarget:{}});t=v.h.render(C,{detail:row,refresh(){}});const dialog=find(t,e=>e.type.name==='DecisionDialog');await dialog.props.confirm('Indok');assert.equal(v.records.filter(r=>r[0]===kind).length,1);assert.ok(v.records.some(r=>r[0]==='set'));assert.ok(v.records.some(r=>r[0]==='invalidate'));assert.ok(text(v.h.render(C,{detail:{...row,status:kind==='approve'?'APPROVED':'REJECTED',canApprove:false},refresh(){}})).includes('szerver'))})
test('decision 409 keeps modal and reason, disables old confirmation, and does not invalidate or show success',async()=>{const v=view();v.api.approve=async()=>{throw failure(409)};const C=v.component('detail','DecisionContent');let t=v.h.render(C,{detail:row,refresh(){}});button(t,'Jóváhagyás').props.onClick({currentTarget:{}});t=v.h.render(C,{detail:row,refresh(){}});await find(t,e=>e.type.name==='DecisionDialog').props.confirm('');t=v.h.render(C,{detail:row,refresh(){}});const dialog=find(t,e=>e.type.name==='DecisionDialog');assert.equal(dialog.props.stale,true);assert.equal(v.records.length,0);assert.ok(!text(t).includes('szerver jóváhagyta'))})
test('global privacy guard cancels and removes former actor scope on role/user change',()=>{const h=hooks();let current={user:{id:'a',role:'MODERATOR'}};const events=[];const cache={cancelQueries:q=>{events.push(['cancel',q]);return Promise.resolve()},removeQueries:q=>events.push(['remove',q])};const shared=load('components/nutrition-corrections/shared.tsx',{react:h.react,'next-auth/react':{useSession:()=>({data:current,status:current?'authenticated':'unauthenticated'})},'@kajai/ui':ui,'next/link':link,'@/components/layout/Header':{default:()=>null},'@/lib/correction-nutrition':nutrition,'@/lib/nutrition-corrections-api':apiModule,'@tanstack/react-query':{useQueryClient:()=>cache}});h.render(shared.CorrectionPrivacyGuard);current={user:{id:'a',role:'USER'}};h.render(shared.CorrectionPrivacyGuard);assert.ok(events.some(e=>e[0]==='remove'&&e[1].queryKey[1]==='a'));current=null;h.render(shared.CorrectionPrivacyGuard);assert.ok(events.some(e=>e[0]==='remove'&&e[1].queryKey.length===1));h.dispose()})

test('closing and reopening after 409 cannot revive the old confirmation',async()=>{const v=view();v.api.approve=async()=>{throw failure(409)};const C=v.component('detail','DecisionContent');const props={detail:row,refresh:async()=>({...row})};let t=v.h.render(C,props);button(t,'Jóváhagyás').props.onClick({currentTarget:{}});t=v.h.render(C,props);await find(t,e=>e.type.name==='DecisionDialog').props.confirm('');t=v.h.render(C,props);find(t,e=>e.type.name==='DecisionDialog').props.onClose();t=v.h.render(C,props);assert.equal(button(t,'Jóváhagyás').props.disabled,true);button(t,'Jóváhagyás').props.onClick({currentTarget:{}});assert.ok(![...elements(v.h.render(C,props))].some(e=>e.type.name==='DecisionDialog'));await button(t,'Adatok frissítése').props.onClick();t=v.h.render(C,props);assert.equal(button(t,'Jóváhagyás').props.disabled,false)})

function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}}
async function conflictView(refresh){const v=view();v.api.approve=async()=>{throw failure(409)};const C=v.component('detail','DecisionContent');const props={detail:row,refresh};let tree=v.h.render(C,props);button(tree,'Jóváhagyás').props.onClick({currentTarget:{}});tree=v.h.render(C,props);await find(tree,e=>e.type.name==='DecisionDialog').props.confirm('');tree=v.h.render(C,props);find(tree,e=>e.type.name==='DecisionDialog').props.onClose();return{v,C,props,render:()=>v.h.render(C,props)}}
for(const [label,response] of [['resolved error',{isSuccess:false,isError:true,data:row}],['cached error',{isSuccess:true,isError:true,data:row}],['other correction',{...row,id:'other'}],['undefined',undefined]])test('409 remains locked on '+label,async()=>{const x=await conflictView(async()=>response);button(x.render(),'Adatok frissítése').props.onClick();await flush();const tree=x.render();assert.equal(button(tree,'Jóváhagyás').props.disabled,true);assert.match(text(tree),/adatfrissítés sikertelen/);button(tree,'Jóváhagyás').props.onClick({currentTarget:{}});assert.ok(![...elements(x.render())].some(e=>e.type.name==='DecisionDialog'))})
for(const [label,error] of [['network',Error('offline')],['HTTP500',failure(500)]])test('409 remains locked on rejected '+label,async()=>{const x=await conflictView(async()=>{throw error});button(x.render(),'Adatok frissítése').props.onClick();await flush();assert.equal(button(x.render(),'Jóváhagyás').props.disabled,true);assert.match(text(x.render()),/adatfrissítés sikertelen/)})
for(const [status,canApprove,isStale] of [['PENDING',true,false],['APPROVED',false,true],['REJECTED',false,false],['PENDING',false,true]])test('successful refresh reevaluates '+status+' canApprove='+canApprove,async()=>{const next={...row,status,canApprove,isStale,reason:'Új szerveradat',approvalBlockedReason:canApprove?null:'Blokkolt'};const x=await conflictView(async()=>next);button(x.render(),'Adatok frissítése').props.onClick();await flush();const tree=x.render();assert.equal(button(tree,'Jóváhagyás').props.disabled,!canApprove);assert.equal(button(tree,'Elutasítás').props.disabled,status!=='PENDING');assert.match(text(tree),/Új szerveradat/);if(canApprove){button(tree,'Jóváhagyás').props.onClick({currentTarget:{}});assert.equal(find(x.render(),e=>e.type.name==='DecisionDialog').props.detail.reason,next.reason)}})
test('approval hides old current values while GET is pending; GET failure preserves status and retry obtains actual food',async()=>{const v=view();const pending=deferred();let calls=0;const fresh={...row,status:'APPROVED',canApprove:false,currentFood:{...food,nutrition:{protein:32,energyKcal:166}},approvalBlockedReason:'Elbírált'};const C=v.component('detail','DecisionContent');const props={detail:row,refresh:()=>++calls===1?pending.promise:Promise.resolve(fresh)};let tree=v.h.render(C,props);button(tree,'Jóváhagyás').props.onClick({currentTarget:{}});tree=v.h.render(C,props);const operation=find(tree,e=>e.type.name==='DecisionDialog').props.confirm('');await flush();tree=v.h.render(C,props);assert.match(text(tree),/élelmiszeradatok frissítése/);assert.equal(find(tree,e=>e.props.currentState).props.currentState,'loading');assert.equal(find(tree,e=>e.props.status==='APPROVED').props.status,'APPROVED');pending.reject(failure(500));await operation;tree=v.h.render(C,props);assert.equal(find(tree,e=>e.props.currentState).props.currentState,'unverified');assert.ok([...elements(tree)].some(e=>e.props.status==='APPROVED'));button(tree,'Adatok frissítése').props.onClick();await flush();tree=v.h.render(C,props);assert.equal(find(tree,e=>e.props.row!==undefined && e.props.current!==undefined).props.current.nutrition.protein,32);assert.ok(!text(tree).includes('nem ellenőrzöttek'))})
test('detail observer keeps cached approved decision visible on GET error and verifies a new request completion',async()=>{const v=view();let options;v.deps['@tanstack/react-query'].useQuery=o=>{options=o;return{data:{...row,status:'APPROVED'},isError:true,error:failure(500),isPending:false,refetch:async settings=>{assert.equal(settings.throwOnError,true);return{isSuccess:true,isError:false,fetchStatus:'idle',data:row}}}};const C=v.component('detail','ModerationDetail');const tree=v.h.render(C,{id:row.id});assert.equal(tree.type.name,'DecisionContent');await assert.rejects(tree.props.refresh(),/friss javaslat/);v.deps['@/lib/nutrition-corrections-api'].correctionsApi.detail=async()=>row;await options.queryFn({signal:undefined});await assert.rejects(tree.props.refresh(),/friss javaslat/)})
for(const [width,client,scroll,expected] of [[375,343,480,true],[375,343,343,false],[1440,1000,1200,false]])test('overflow hint measures viewport '+width+' scrollWidth '+scroll,()=>{const originalWindow=global.window,originalObserver=global.ResizeObserver;let callback;global.window={innerWidth:width,addEventListener(){},removeEventListener(){}};global.ResizeObserver=class{constructor(fn){callback=fn}observe(){}disconnect(){}};try{const h=hooks();const C=load('components/nutrition-corrections/comparison.tsx',{react:h.react,'@/lib/correction-nutrition':nutrition}).Comparison;const props={original:food.nutrition,proposed:row.proposedNutrition,current:food.nutrition};let tree=h.render(C,props);find(tree,e=>e.props.role==='region').ref.current={clientWidth:client,scrollWidth:scroll,querySelector:()=>null};tree=h.render(C,{...props,current:{...food.nutrition}});callback();tree=h.render(C,props);assert.equal(text(tree).includes('Húzd oldalra'),expected);assert.equal(find(tree,e=>e.props.role==='region').props.tabIndex,0);h.dispose()}finally{global.window=originalWindow;global.ResizeObserver=originalObserver}})
test('unverified comparison never renders old current nutrient values',()=>{const h=hooks();const C=load('components/nutrition-corrections/comparison.tsx',{react:h.react,'@/lib/correction-nutrition':nutrition}).Comparison;for(const currentState of ['loading','unverified']){const tree=h.render(C,{original:{protein:29},proposed:{protein:31},current:{protein:77},currentState});assert.ok(!text(tree).includes('77'));assert.match(text(tree),currentState==='loading'?/Frissítés/:/Nem ellenőrzött/)}})
for(const action of ['approve','reject'])test('fixture '+action+' has correct FoodItem side effect',async()=>{const vm=require('node:vm');const source=fs.readFileSync(path.resolve(__dirname,'preview-nutrition-corrections.cjs'),'utf8');const entry=JSON.parse(source.match(/const entry = (".*")/)[1]);const snippet=entry.slice(entry.indexOf('const food='),entry.indexOf('const cache='));const client={defaults:{}};const context=vm.createContext({structuredClone,apiClient:client,AxiosError:require('axios').AxiosError,setTimeout:fn=>fn()});vm.runInContext(snippet+';this.readFood=()=>JSON.stringify(food.nutrition)',context);const before=context.readFood();await client.defaults.adapter({method:'post',url:'/moderation/nutrition-corrections/correction/'+action,data:JSON.stringify({reason:'Indok'})});const after=JSON.parse(context.readFood());if(action==='approve'){assert.equal(after.energyKcal,165);assert.equal(after.protein,31)}else assert.equal(context.readFood(),before)})

test('cached approved detail with failed GET marks current values unverified',()=>{const v=view();const C=v.component('detail','DecisionContent');const tree=v.h.render(C,{detail:{...row,status:'APPROVED',canApprove:false},readError:failure(500),refresh:async()=>row});assert.equal(find(tree,e=>e.props.currentState).props.currentState,'unverified');assert.ok([...elements(tree)].some(e=>e.props.status==='APPROVED'))})
test('parent refresh accepts only a completed GET for the requested correction',async()=>{const v=view();let options;let result=row;v.deps['@/lib/nutrition-corrections-api'].correctionsApi.detail=async()=>result;v.deps['@tanstack/react-query'].useQuery=o=>{options=o;return{data:row,isPending:false,isError:false,isFetching:false,refetch:async settings=>{assert.equal(settings.throwOnError,true);const data=await options.queryFn({signal:undefined});return{isSuccess:true,isError:false,fetchStatus:'idle',data}}}};const tree=v.h.render(v.component('detail','ModerationDetail'),{id:row.id});assert.equal((await tree.props.refresh()).id,row.id);result={...row,id:'other'};await assert.rejects(tree.props.refresh(),/Eltérő javaslat/)})
const baseDraft=()=>nutrition.draftValues(nutrition.normalizeNutrition(food.nutrition))
const flags=(value)=>allergensModule.allergenDraftValues(allergensModule.normalizeAllergens(value))
for(const {key,label} of foodFields.allergenOptions)test('allergen '+key+' unknown is distinct from explicit false and true',()=>{
 assert.equal(allergensModule.allergenDisplay(null,key),'Nincs adat')
 assert.equal(allergensModule.allergenDisplay({[key]:false},key),'Nem tartalmazza')
 assert.equal(allergensModule.allergenDisplay({[key]:true},key),'Tartalmazza')
 const draft=flags({});draft[key]='false'
 const result=allergensModule.buildFoodCorrection(food.nutrition,baseDraft(),null,draft,' Címke ')
 assert.equal(result.nutrition,undefined);assert.deepEqual(result.allergens.patch,{[key]:false});assert.equal(result.reason,'Címke');assert.ok(label)
})
for(const raw of [null,{kcal:180,proteinG:20},{source:'unsupported',proteinG:20}])test('allergen-only builder preserves nutrition without normalizing it: '+JSON.stringify(raw),()=>{
 const draft=allergensModule.emptyNutritionDraft(raw)
 const result=allergensModule.buildFoodCorrection(raw,draft,{milk:false},flags({milk:true}),'Címke')
 assert.equal(result.nutrition,undefined);assert.deepEqual(result.allergens.patch,{milk:true})
})
test('builder sends only genuinely changed groups and preserves untouched flags',()=>{
 const initial={milk:false,egg:true};const draft=baseDraft();draft.protein='31.0'
 let result=allergensModule.buildFoodCorrection(food.nutrition,draft,initial,flags(initial),'Címke')
 assert.deepEqual(result.nutrition.patch,{protein:31});assert.equal(result.allergens,undefined)
 result=allergensModule.buildFoodCorrection(food.nutrition,draft,initial,flags({...initial,milk:true}),'Címke')
 assert.deepEqual(result.allergens.patch,{milk:true});assert.deepEqual(result.allergens.full,{milk:true,egg:true})
 assert.throws(()=>allergensModule.buildFoodCorrection(food.nutrition,baseDraft(),initial,flags(initial),'Címke'),/változtass/)
})
for(const raw of [{milk:null},{milk:0},{milk:'false'},{unknown:true},[]])test('unsupported allergen data is never displayed as false: '+JSON.stringify(raw),()=>{
 assert.throws(()=>allergensModule.normalizeAllergens(raw));assert.equal(allergensModule.allergenDisplay(raw,'milk'),'Nem támogatott adat')
})
test('known flags cannot be cleared and reason remains mandatory for allergen-only',()=>{
 const initial={milk:true},draft=flags(initial);draft.milk=''
 assert.throws(()=>allergensModule.buildFoodCorrection(food.nutrition,baseDraft(),initial,draft,'Címke'),/nem törölhető/)
 for(const reason of [' ','x'.repeat(1001)])assert.throws(()=>allergensModule.buildFoodCorrection(food.nutrition,baseDraft(),{},flags({milk:true}),reason),/indoklás/)
})
test('form has 14 tri-state labeled selectors and allergen-only confirmation sends no nutrition',async()=>{
 const v=view(),C=v.component('submission','CorrectionForm');const props={food:{...food,allergens:{milk:false}}}
 let tree=v.h.render(C,props)
 assert.equal([...elements(tree)].filter(e=>e.type===ui.Select).length,14)
 assert.equal(field(tree,'allergen-milk').props.value,'false');assert.equal(field(tree,'allergen-egg').props.value,'')
 change(field(tree,'allergen-milk'),'true');tree=v.h.render(C,props);change(field(tree,'submission-reason'),' Címke ')
 tree=v.h.render(C,props);find(tree,e=>e.type==='form').props.onSubmit({preventDefault(){}})
 tree=v.h.render(C,props);const comparison=find(tree,e=>e.props.original!==undefined)
 assert.deepEqual(comparison.props.proposed,{milk:true})
 await button(tree,'Javaslat beküldése').props.onClick()
 assert.deepEqual(v.records.find(r=>r[0]==='submit'),['submit','food',undefined,'Címke',{milk:true}])
})
test('allergen background refetch preserves edits and blocks stale submission until explicit reload',()=>{
 const v=view(),C=v.component('submission','CorrectionForm');let props={food:{...food,allergens:{milk:false}}}
 let tree=v.h.render(C,props);change(field(tree,'allergen-milk'),'true')
 props={food:{...props.food,allergens:{milk:false,egg:true}}};tree=v.h.render(C,props)
 assert.equal(field(tree,'allergen-milk').props.value,'true');assert.equal(button(tree,'Változások előnézete').props.disabled,true)
 button(tree,'Aktuális adatok betöltése').props.onClick();tree=v.h.render(C,props)
 assert.equal(field(tree,'allergen-milk').props.value,'false');assert.equal(field(tree,'allergen-egg').props.value,'true')
})
test('allergen API serializes optional groups without actor or false defaults',async()=>{
 const previous=baseApi.apiClient.post;let request
 baseApi.apiClient.post=async(...args)=>{request=args;return{data:row}}
 try{await apiModule.correctionsApi.submit('food',undefined,' Címke ',{milk:false});assert.deepEqual(request[1],{allergens:{milk:false},reason:'Címke'})}finally{baseApi.apiClient.post=previous}
})
for(const [kind,nutrition,allergens] of [['NUTRITION',true,false],['ALLERGEN',false,true],['COMBINED',true,true]])test('comparison chooses server-confirmed data groups: '+kind,()=>{
 const component=load('components/nutrition-corrections/allergen-comparison.tsx',{'@kajai/ui':ui,'@/lib/correction-allergens':allergensModule,'./comparison':{Comparison:()=>null}})
 const tree=component.CorrectionComparison({row:{...row,kind},current:{...food,allergens:{milk:true}}})
 const labels=[...elements(tree)].map(e=>e.props['aria-label'])
 assert.equal(labels.includes('Tápértékek összehasonlítása'),nutrition);assert.equal(labels.includes('Allergének összehasonlítása'),allergens)
})
for(const currentState of ['loading','unverified'])test('allergen comparison hides old current assertions during '+currentState,()=>{
 const h=hooks(),C=load('components/nutrition-corrections/allergen-comparison.tsx',{react:h.react,'@kajai/ui':ui,'@/lib/correction-allergens':allergensModule,'./comparison':{Comparison:()=>null}}).AllergenComparison
 const tree=h.render(C,{original:{},proposed:{milk:false},current:{milk:true},currentState})
 const cells=[...elements(tree)].filter(e=>e.type==='td').map(text)
 assert.ok(!cells.includes('Tartalmazza'));assert.ok(cells.includes(currentState==='loading'?'Frissítés…':'Nem ellenőrzött'))
 assert.equal(find(tree,e=>e.props.role==='region').props.tabIndex,0)
})
test('allergen approval keeps confirmed status but masks current flags until successful GET; 500 retry recovers server flags',async()=>{
 const v=view(),C=v.component('detail','DecisionContent'),pending=deferred();let count=0
 const current={...row,kind:'ALLERGEN',originalAllergens:{milk:false},proposedAllergens:{milk:true},originalNutrition:food.nutrition,proposedNutrition:food.nutrition,currentFood:{...food,allergens:{milk:false}}}
 v.api.approve=async()=>({...current,status:'APPROVED'})
 const fresh={...current,status:'APPROVED',canApprove:false,currentFood:{...food,allergens:{milk:true,egg:false}}}
 const props={detail:current,refresh:()=>++count===1?pending.promise:Promise.resolve(fresh)}
 let tree=v.h.render(C,props);button(tree,'Jóváhagyás').props.onClick({currentTarget:{}});tree=v.h.render(C,props)
 const operation=find(tree,e=>e.type.name==='DecisionDialog').props.confirm('');await flush();tree=v.h.render(C,props)
 assert.equal(find(tree,e=>e.props.row&&e.props.current).props.currentState,'loading')
 pending.reject(failure(500));await operation;tree=v.h.render(C,props)
 assert.equal(find(tree,e=>e.props.row&&e.props.current).props.currentState,'unverified');assert.ok([...elements(tree)].some(e=>e.props.status==='APPROVED'))
 button(tree,'Adatok frissítése').props.onClick();await flush();tree=v.h.render(C,props)
 assert.deepEqual(find(tree,e=>e.props.row&&e.props.current).props.current.allergens,{milk:true,egg:false})
})
for(const kind of ['ALLERGEN','COMBINED'])for(const action of ['approve','reject'])test('fixture '+kind+' '+action+' updates only approved data groups',async()=>{
 const vm=require('node:vm');const source=fs.readFileSync(path.resolve(__dirname,'preview-nutrition-corrections.cjs'),'utf8');const entry=JSON.parse(source.match(/const entry = (".*")/)[1]);const snippet=entry.slice(entry.indexOf('const food='),entry.indexOf('const cache='));const client={defaults:{}}
 const context=vm.createContext({structuredClone,apiClient:client,AxiosError:require('axios').AxiosError,setTimeout:fn=>fn(),cache:{resetQueries(){}}})
 vm.runInContext(snippet+`;scenario('${kind}');this.read=()=>JSON.stringify(food)`,context)
 const before=JSON.parse(context.read());await client.defaults.adapter({method:'post',url:'/moderation/nutrition-corrections/correction/'+action,data:JSON.stringify({reason:'Indok'})});const after=JSON.parse(context.read())
 if(action==='reject')assert.deepEqual(after,before)
 else{assert.equal(after.allergens.milk,true);assert.equal(after.allergens.gluten,false);assert.equal(after.nutrition.protein,kind==='ALLERGEN'?29:31)}
})
test('unsupported nutrition stays read-only but does not block a valid allergen-only form',async()=>{
 const v=view(),C=v.component('submission','CorrectionForm');const props={food:{...food,nutrition:{source:'legacy'},allergens:null}}
 let tree=v.h.render(C,props);assert.equal(field(tree,'nutrient-protein').props.disabled,true);assert.equal(field(tree,'allergen-milk').props.disabled,false)
 change(field(tree,'allergen-milk'),'false');tree=v.h.render(C,props);change(field(tree,'submission-reason'),'Címke');tree=v.h.render(C,props)
 find(tree,e=>e.type==='form').props.onSubmit({preventDefault(){}});tree=v.h.render(C,props)
 await button(tree,'Javaslat beküldése').props.onClick();assert.deepEqual(v.records.find(r=>r[0]==='submit'),['submit','food',undefined,'Címke',{milk:false}])
})
test('true-to-false is explicit, unchanged true/false flags are omitted, and unsupported allergens do not block nutrition-only',()=>{
 const initial={milk:true,egg:false};const result=allergensModule.buildFoodCorrection(food.nutrition,baseDraft(),initial,flags({milk:false,egg:false}),'Címke')
 assert.deepEqual(result.allergens.patch,{milk:false});const draft=baseDraft();draft.protein='31'
 const nutritionOnly=allergensModule.buildFoodCorrection(food.nutrition,draft,{legacy:'unknown'},flags({}),'Címke')
 assert.deepEqual(nutritionOnly.nutrition.patch,{protein:31});assert.equal(nutritionOnly.allergens,undefined)
})

// KAI-91: on staging the API answered 401 while the web session was valid, and the page refreshed
// the session in an endless loop. These pin the two halves of that loop.
function sharedWith(h, useSession, query = {}) {
  return load('components/nutrition-corrections/shared.tsx', { react: h.react, 'next-auth/react': { useSession }, '@kajai/ui': ui, 'next/link': link, '@/components/layout/Header': { default: () => null }, '@/lib/correction-nutrition': nutrition, '@/lib/nutrition-corrections-api': apiModule, '@tanstack/react-query': query })
}
test('a 401/403 refreshes the session once per failed response, not after every refresh', () => {
  const h = hooks(); let updates = 0
  // Like NextAuth, update() is a new function after every session change.
  const shared = sharedWith(h, () => ({ data: { user: { id: 'actor', role: 'USER' } }, status: 'authenticated', update: async () => { updates++ } }))
  const unauthorized = failure(401)
  for (let i = 0; i < 3; i++) h.render(shared.ErrorPanel, { error: unauthorized })
  assert.equal(updates, 1)
  h.render(shared.ErrorPanel, { error: failure(403) }); assert.equal(updates, 2)
  h.render(shared.ErrorPanel, { error: failure(500) }); assert.equal(updates, 2)
})
test('a session refresh keeps the page mounted and its cache; signing out still clears it', () => {
  const h = hooks(); const events = []
  const cache = { cancelQueries: async (q) => events.push(['cancel', q]), removeQueries: (q) => events.push(['remove', q]) }
  let state = { data: { user: { id: 'actor', role: 'USER' } }, status: 'authenticated' }
  const shared = sharedWith(h, () => state, { useQueryClient: () => cache })
  h.render(shared.CorrectionPrivacyGuard)
  state = { ...state, status: 'loading' } // update() in flight: the session data stays valid
  h.render(shared.CorrectionPrivacyGuard)
  assert.deepEqual(events, [])
  assert.equal(shared.useCorrectionSession().allowed, true)
  state = { data: undefined, status: 'loading' } // first load: nothing to show yet
  assert.equal(shared.useCorrectionSession().allowed, false)
  state = { data: null, status: 'unauthenticated' }
  h.render(shared.CorrectionPrivacyGuard)
  assert.ok(events.some((e) => e[0] === 'remove' && e[1].queryKey.length === 1))
  assert.equal(shared.useCorrectionSession().allowed, false)
  h.dispose()
})
