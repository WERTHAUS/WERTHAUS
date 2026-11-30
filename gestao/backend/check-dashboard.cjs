// Contract tests with an isolated in-memory server. No browser or network access.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto'),path=require('node:path');
const directory=path.resolve(__dirname,'..');
const script=fs.readFileSync(path.join(directory,'dashboard.js'),'utf8');
const html=fs.readFileSync(path.join(directory,'index.html'),'utf8');
let server={schema:2,baseDate:'2026-11-30',savedAt:'2026-11-30T12:00:00Z',projects:Array.from({length:6},(_,i)=>({code:'T0'+i,name:'Projeto de teste '+i,phase:i%5,tone:'active',status:'Em teste',badge:'Teste',summary:'Resumo genérico',cardNext:'Próxima etapa de teste',current:['Situação de teste'],pending:[],dependencies:[],notes:[],nextLabel:'Próxima ação',next:'Revisar',owner:'Equipe de teste',due:'A definir',version:1,updatedAt:'2026-11-30T12:00:00Z'})),comments:[],history:[]};
let epoch=Date.parse(server.savedAt),callback,failNext=false;
const calls=[];function next(){server.savedAt=new Date(epoch+=1000).toISOString();return structuredClone(server);}
const fakeAPI={
 async boot(fn){callback=fn;},async refresh(){const result=next();callback(result);return result;},
 async update(code,version,patch){calls.push({type:'update',code,version,patch});if(failNext){failNext=false;throw Error('A ficha foi atualizada em outro dispositivo.');}const p=server.projects.find(p=>p.code===code);assert.equal(version,p.version);Object.assign(p,patch,{version:p.version+1});return next();},
 async addComment(code,field,content){calls.push({type:'comment',code,field,content});server.comments.push({id:crypto.randomUUID(),project_code:code,field,content,state:'open',author:'Teste',created_at:new Date().toISOString()});return next();},
 async setCommentState(id,state){server.comments.find(c=>c.id===id).state=state;return next();},
};
const handlers={},windowEvents={},elements=new Map();
function element(dataset={}){return {dataset,value:'',textContent:'',innerHTML:'',hidden:false,open:false,classList:{toggle(){},add(){},remove(){}},setAttribute(){},addEventListener(name,fn){this[name]=fn;},showModal(){this.open=true;},close(){this.open=false;},focus(){}};}
const tabs=['sheet','comments','history'].map(tab=>element({tab})),nav=['board','comments'].map(action=>element({action}));
function get(id){if(!elements.has(id))elements.set(id,element());return elements.get(id);}get('status-filter').value='all';get('app-shell').hidden=true;
const document={body:{classList:{add(){},remove(){}}},getElementById:get,querySelectorAll(selector){if(selector==='[data-tab]')return tabs;if(selector==='.topbar nav button')return nav;return[];},addEventListener(name,fn){handlers[name]=fn;}};
const window={WhPortfolioAPI:fakeAPI,addEventListener(name,fn){windowEvents[name]=fn;},print(){}};
vm.runInNewContext(script,{window,document,structuredClone,crypto,console,setTimeout:()=>0,setInterval:()=>0,clearTimeout(){},confirm:()=>true,navigator:{clipboard:{writeText:async()=>{}}},Blob,URL});
const click=dataset=>handlers.click({target:{closest:()=>({dataset})}});
const input=(field,value)=>handlers.input({target:{dataset:{field},value}});
(async()=>{
 assert.equal((get('board').innerHTML.match(/data-project=/g)||[]).length,0,'No private data before authentication');
 callback(structuredClone(server));assert.equal((get('board').innerHTML.match(/data-project=/g)||[]).length,6);
 await click({project:'T00'});await click({action:'edit'});input('owner','Responsável atualizado');await click({action:'save-edit'});
 assert.equal(server.projects[0].owner,'Responsável atualizado');assert.equal(server.projects[0].version,2);
 await click({commentField:'next'});get('comment-content').value='Revisar esta ação';get('comment-field').value='next';await click({action:'save-comment'});
 assert.equal(server.comments[0].field,'next');assert.equal(server.comments[0].project_code,'T00');
 await click({resolve:server.comments[0].id});assert.equal(server.comments[0].state,'resolved');
 await click({action:'edit'});input('owner','Não salvar em conflito');failNext=true;await click({action:'save-edit'});
 assert.equal(server.projects[0].owner,'Responsável atualizado');assert.equal(get('dialog-error').hidden,false);assert.match(get('dialog-error').textContent,/outro dispositivo/);
 windowEvents['portfolio-signed-out']();assert.equal(get('project-panel').innerHTML,'');assert.equal(get('board').innerHTML,'');assert.equal(get('project-dialog').open,false);
 assert(!/portfolio-snapshot|"projects"\s*:\s*\[\s*\{/.test(html+script));
 assert(!/localStorage/.test(script),'No browser-only data persistence');
 assert(!/service_role|sb_secret_/.test(fs.readFileSync(path.join(directory,'config.js'),'utf8').replace(/\/\/[^\n]*/g,'')));
 console.log('PASS: authentication boundary, six cards, server-side save contract, linked comments, resolution, version conflicts, visible save errors, sign-out data cleanup, no embedded customer data.');
})().catch(error=>{console.error(error);process.exitCode=1;});
