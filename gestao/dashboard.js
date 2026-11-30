(()=>{
'use strict';
const PHASES=['Entrada e diagnóstico','Projetos e escopo','Orçamento e viabilidade','Planejamento e mobilização','Execução','Entrega e encerramento','Concluídos'];
const FIELDS={general:'Geral',status:'Fase e situação',summary:'Resumo do cartão',current:'Situação informada',pending:'Serviços a executar',next:'Próxima ação',owner:'Responsável e prazo',dependencies:'Dependências',notes:'Observações'};
const TONES={active:'Em andamento',action:'Ação interna',wait:'Aguardando terceiro',suspended:'Contrato suspenso'};
const el=id=>document.getElementById(id);
const api=window.WhPortfolioAPI;let mutating=false;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=value=>new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
let state={schema:2,projects:[],comments:[],history:[],savedAt:null};
let view='board',selected=null,tab='sheet',editing=false,draft=null,dirty=false,dragging=null,commentDraft='',commentTarget='general',timer;
function project(){return state.projects.find(p=>p.code===selected);}
function comments(code){return state.comments.filter(c=>!code||c.project_code===code).sort((a,b)=>b.created_at.localeCompare(a.created_at));}
function openComments(code){return comments(code).filter(c=>c.state==='open');}
function notify(message){clearTimeout(timer);const notice=el('project-dialog').open?el('dialog-notice'):el('toast');notice.textContent=message;notice.hidden=false;timer=setTimeout(()=>notice.hidden=true,6000);}
function storageWarning(message){const box=el('project-dialog').open?el('dialog-error'):el('storage-error');box.textContent=message;box.hidden=false;}

function applySnapshot(snapshot){
 if(state.savedAt&&new Date(snapshot.savedAt)<new Date(state.savedAt))return;
 state=snapshot;el('save-state').textContent='Dados sincronizados · '+fmt(state.savedAt);renderBoard();
 if(selected&&!editing&&!commentDraft.trim())renderDialog();
}
async function mutation(action){
 if(mutating)throw new Error('Aguarde a gravação em andamento.');
 mutating=true;document.body.classList.add('is-saving');el('save-state').textContent='Salvando alterações...';
 try{return await action();}finally{mutating=false;document.body.classList.remove('is-saving');el('save-state').textContent=state.savedAt?'Dados sincronizados · '+fmt(state.savedAt):'Aguardando conexão';}
}
async function update(code,patch,version){
 const result=await mutation(()=>api.update(code,version,patch));applySnapshot(result);return true;
}

function renderBoard(){
 const search=el('search').value.toLocaleLowerCase('pt-BR'),filter=el('status-filter').value;
 const visible=state.projects.filter(p=>(filter==='all'||p.tone===filter)&&(p.code+' '+p.name+' '+p.summary).toLocaleLowerCase('pt-BR').includes(search));
 el('board').innerHTML=PHASES.map((phase,index)=>{const list=visible.filter(p=>p.phase===index);return `<section class="lane ${list.length?'has-projects':''}" data-phase="${index}"><header class="lane-heading"><span class="lane-marker marker-${index}"></span><h2>${esc(phase)}</h2><span class="lane-count">${list.length}</span></header><div class="lane-body">${list.length?list.map(p=>`<button class="project-card" draggable="true" data-project="${p.code}" aria-label="Abrir ficha ${p.code} ${esc(p.name)}"><div class="card-id"><span>PROJETO ${p.code}</span><span aria-hidden="true">⋮⋮</span></div><h3>${esc(p.name)}</h3><span class="status-badge tone-${p.tone}">${esc(p.badge)}</span><p class="card-summary">${esc(p.summary)}</p><div class="card-next"><span>PRÓXIMO PASSO / ATENÇÃO</span><p>${esc(p.cardNext)}</p></div><footer><span>Ficha de acompanhamento</span>${openComments(p.code).length?`<span class="card-comments">${openComments(p.code).length} comentário(s)</span>`:''}</footer></button>`).join(''):`<div class="lane-empty"><span class="empty-dash"></span><p>${search||filter!=='all'?'Nenhum resultado':'Sem projetos nesta fase'}</p></div>`}</div></section>`;}).join('');
 el('nav-count').textContent=openComments().length;el('total-count').textContent=view==='board'?state.projects.length:openComments().length;
 if(view==='comments')renderGlobalComments();
}
function commentCard(c,global=false){const p=state.projects.find(p=>p.code===c.project_code);return `<article class="comment-card ${c.state==='resolved'?'resolved':''}"><div class="comment-top"><span class="field-label">${global?esc(c.project_code+' · '+p.name)+' / ':''}${esc(FIELDS[c.field])}</span><span class="comment-state ${c.state}">${c.state==='open'?'Aberto':'Resolvido'}</span></div><p>${esc(c.content)}</p><footer><span>${esc(c.author)} · ${fmt(c.created_at)}</span><div>${global?`<button class="text-button" data-open-comments="${c.project_code}">Abrir ficha</button>`:''}<button class="text-button" data-resolve="${c.id}">${c.state==='open'?'Marcar como resolvido':'Reabrir'}</button></div></footer></article>`;}
function renderGlobalComments(){const list=openComments();el('global-comments').innerHTML=list.length?`<div class="comment-help"><p>Copie os comentários para esta conversa e peça a revisão. Cada comentário fica vinculado ao campo indicado até ser marcado como resolvido.</p></div>${list.map(c=>commentCard(c,true)).join('')}`:`<div class="page-empty"><h2>Nenhum comentário aberto</h2><p>Abra uma ficha e use “Comentar” no ponto que deseja revisar.</p><button class="button primary" data-action="board">Ver projetos</button></div>`;}
function setView(value){view=value;el('board').hidden=value!=='board';el('global-comments').hidden=value!=='comments';el('board-controls').hidden=value!=='board';el('copy-all').hidden=value!=='comments';el('page-title').textContent=value==='board'?'Visão do portfólio':'Comentários para revisão';el('view-title').textContent=value==='board'?'Quadro de projetos':'Comentários abertos';document.querySelectorAll('.topbar nav button').forEach(b=>b.classList.toggle('active',b.dataset.action===value));renderBoard();}
function open(code,target='sheet'){el('dialog-error').hidden=true;el('dialog-notice').hidden=true;selected=code;tab=target;draft=null;editing=false;dirty=false;commentDraft='';commentTarget='general';renderDialog();el('project-dialog').showModal();}
function close(){if((dirty||commentDraft.trim())&&!confirm('Descartar as alterações ou o comentário que ainda não foram salvos?'))return;el('project-dialog').close();selected=null;editing=false;dirty=false;commentDraft='';}
function field(label,key,multiline=false){const value=draft[key];return `<label>${esc(label)}${multiline?`<textarea data-field="${key}" rows="${Array.isArray(value)?Math.max(3,value.length+1):3}">${esc(Array.isArray(value)?value.join('\n'):value)}</textarea>`:`<input data-field="${key}" value="${esc(value)}">`}</label>`;}
function points(title,key){const items=project()[key];return `<section class="sheet-section"><div class="section-title"><h3>${title}</h3>${editing?'':`<button class="text-button" data-comment-field="${key}">Comentar</button>`}</div>${editing?field(title,key,true):items.length?`<ul class="point-list">${items.map(p=>`<li>${esc(p)}</li>`).join('')}</ul>`:'<p class="empty-copy">Nenhum item registrado.</p>'}</section>`;}
function renderDialog(){
 const p=project();if(!p)return;
 el('dialog-code').textContent='FICHA DE ACOMPANHAMENTO · '+p.code;el('dialog-title').textContent=p.name;el('dialog-phase').textContent=PHASES[p.phase];el('detail-comment-count').textContent=openComments(p.code).length;el('edit-button').hidden=editing;
 document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-selected',String(b.dataset.tab===tab));b.disabled=editing&&b.dataset.tab!=='sheet';});
 el('dialog-footer-label').textContent=editing?(dirty?'Alterações ainda não salvas':'Edite os campos e salve ao concluir.'):'Versão '+p.version+' · '+fmt(p.updatedAt);
 el('dialog-footer-actions').innerHTML=editing?'<button class="button secondary" data-action="cancel-edit">Cancelar</button><button class="button primary" data-action="save-edit">Salvar alterações</button>':'<button class="button secondary" data-action="close">Fechar ficha</button>';
 if(tab==='sheet'){
  const identification=editing?`<section class="sheet-section"><h3>Identificação e posição no quadro</h3><div class="edit-grid">${field('Nome do projeto','name')}<label>Fase<select data-field="phase">${PHASES.map((name,i)=>`<option value="${i}" ${i===draft.phase?'selected':''}>${esc(name)}</option>`).join('')}</select></label><label>Tipo de situação<select data-field="tone">${Object.entries(TONES).map(([value,name])=>`<option value="${value}" ${value===draft.tone?'selected':''}>${name}</option>`).join('')}</select></label>${field('Etiqueta do cartão','badge')}${field('Situação detalhada','status')}${field('Resumo do cartão','summary',true)}${field('Destaque do cartão','cardNext',true)}</div></section>`:'';
  el('project-panel').innerHTML=`<div class="sheet-layout"><div class="sheet-main">${identification}${points('Situação informada','current')}${points('Serviços a executar','pending')}${points('Dependências','dependencies')}${points('Observações','notes')}</div><aside class="sheet-sidebar"><div class="next-action-box"><div class="section-title"><h3>Próxima ação</h3>${editing?'':'<button class="text-button" data-comment-field="next">Comentar</button>'}</div>${editing?field('Título da ação','nextLabel')+field('Descrição','next',true):`<span class="action-label">${esc(p.nextLabel)}</span><p>${esc(p.next)}</p>`}</div><div class="responsibility-box"><div class="section-title"><h3>Responsável e prazo</h3>${editing?'':'<button class="text-button" data-comment-field="owner">Comentar</button>'}</div>${editing?field('Responsável','owner')+field('Prazo da próxima ação','due',true):`<div class="meta-row"><div><span>Responsável</span><p>${esc(p.owner)}</p></div></div><div class="meta-row"><div><span>Prazo da próxima ação</span><p>${esc(p.due)}</p></div></div>`}</div>${editing?'':`<div class="sheet-status"><span class="status-badge tone-${p.tone}">${esc(p.status)}</span><button class="text-button" data-comment-field="status">Comentar</button></div>`}</aside></div>`;
 }else if(tab==='comments'){
  const list=comments(p.code);el('project-panel').innerHTML=`<section class="comments-panel"><div class="composer"><h3>Registrar um ajuste</h3><p>Indique o ponto e o que deve mudar. Depois, copie o pedido para o ChatGPT.</p><label>Ponto da ficha<select id="comment-field">${Object.entries(FIELDS).map(([value,label])=>`<option value="${value}" ${commentTarget===value?'selected':''}>${label}</option>`).join('')}</select></label><label>Comentário<textarea id="comment-content" rows="4" maxlength="6000" placeholder="O que precisa ser ajustado neste ponto?">${esc(commentDraft)}</textarea></label><div class="composer-actions"><span>O comentário será salvo neste navegador.</span><button class="button primary" data-action="save-comment">Salvar comentário</button></div></div><div class="comment-list-heading"><h3>Comentários da ficha (${list.length})</h3><button class="text-button" data-action="copy-project">Copiar pedido para o ChatGPT</button></div>${list.length?list.map(c=>commentCard(c)).join(''):'<div class="inline-empty">Nenhum comentário nesta ficha.</div>'}</section>`;
 }else{const history=state.history.filter(e=>e.project_code===p.code);el('project-panel').innerHTML=`<section class="history-panel">${history.length?history.map(e=>`<article class="history-event"><div><p>${esc(e.summary)}</p><span>${esc(e.author)} · ${fmt(e.created_at)}</span></div></article>`).join(''):'<div class="inline-empty">Ficha criada a partir da base de 30/11/2026. Novas edições e comentários aparecerão aqui.</div>'}</section>`;}
}
async function copy(list){if(!list.length){notify('Não há comentários abertos para enviar.');return;}const text='Revise o dashboard WERTHAUS com base nas fichas e comentários abaixo. Aplique somente os ajustes solicitados, preserve os demais dados e gere uma cópia atualizada. Marque como resolvidos apenas os comentários atendidos.\n\n'+JSON.stringify({base:state.savedAt,projects:state.projects.filter(p=>list.some(c=>c.project_code===p.code)),comments:list},null,2);try{await navigator.clipboard.writeText(text);notify('Pedido copiado. Cole nesta conversa para eu aplicar os ajustes.');}catch{const a=document.createElement('textarea');a.value=text;a.style.cssText='position:fixed;opacity:0';document.body.append(a);a.select();const ok=document.execCommand('copy');a.remove();if(ok)notify('Pedido copiado. Cole na conversa com o ChatGPT.');else downloadText('Comentarios_WERTHAUS.txt',text,'text/plain');}}
function downloadText(name,text,type){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function download(){
 if(dirty||commentDraft.trim()){notify('Salve ou cancele as alterações antes de exportar.');return;}
 downloadText('Portfolio_WERTHAUS_'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(state,null,2),'application/json;charset=utf-8');notify('Dados exportados com fichas, comentários e histórico.');
}
document.addEventListener('click',async event=>{
 if(mutating)return;
 try{
 const target=event.target.closest('button');if(!target)return;
 if(target.dataset.project){open(target.dataset.project);return;}if(target.dataset.openComments){open(target.dataset.openComments,'comments');return;}
 if(target.dataset.commentField){commentTarget=target.dataset.commentField;tab='comments';renderDialog();el('comment-content').focus();return;}
 if(target.dataset.tab){tab=target.dataset.tab;renderDialog();return;}
 if(target.dataset.resolve){
  const c=state.comments.find(c=>c.id===target.dataset.resolve);const result=await mutation(()=>api.setCommentState(c.id,c.state==='open'?'resolved':'open'));
  applySnapshot(result);if(selected)renderDialog();notify('Estado do comentário atualizado.');return;
 }

 switch(target.dataset.action){
  case 'board':case 'comments':setView(target.dataset.action);break;
  case 'close':close();break;
  case 'edit':draft=structuredClone(project());editing=true;dirty=false;tab='sheet';renderDialog();break;
  case 'cancel-edit':if(!dirty||confirm('Descartar as alterações?')){editing=false;draft=null;dirty=false;renderDialog();}break;
  case 'save-edit':{
   for(const key of ['name','status','badge'])if(!String(draft[key]).trim()){notify('Preencha o campo '+key+'.');return;}
   const patch={};for(const key of ['name','phase','status','badge','tone','summary','cardNext','current','pending','nextLabel','next','owner','due','dependencies','notes']){let value=draft[key];if(Array.isArray(value))value=value.map(s=>s.trim()).filter(Boolean);if(JSON.stringify(value)!==JSON.stringify(project()[key]))patch[key]=value;}
   if(!Object.keys(patch).length){editing=false;dirty=false;renderDialog();return;}
   if(await update(selected,patch,draft.version)){editing=false;dirty=false;renderDialog();notify('Ficha atualizada.');}break;
  }
  case 'save-comment':{
   const content=el('comment-content').value.trim();if(!content){notify('Escreva o comentário antes de salvar.');return;}
   const field=el('comment-field').value;
   const result=await mutation(()=>api.addComment(selected,field,content));commentDraft='';applySnapshot(result);renderDialog();notify('Comentário salvo no portfólio.');break;
  }

  case 'copy-project':void copy(openComments(selected));break;
  case 'copy-all':void copy(openComments());break;
  case 'download':download();break;
  case 'print':setView('board');window.print();break;
 }
 }catch(error){storageWarning(error.message);notify(error.message);}
});
document.addEventListener('input',event=>{const target=event.target;if(target.id==='search'){renderBoard();return;}if(target.id==='comment-content'){commentDraft=target.value;return;}if(target.dataset.field&&draft){const key=target.dataset.field;draft[key]=['current','pending','dependencies','notes'].includes(key)?target.value.split('\n'):key==='phase'?Number(target.value):target.value;dirty=true;el('dialog-footer-label').textContent='Alterações ainda não salvas';}});
document.addEventListener('change',event=>{if(event.target.id==='status-filter')renderBoard();if(event.target.id==='comment-field')commentTarget=event.target.value;});
el('board').addEventListener('dragstart',event=>{const card=event.target.closest('[data-project]');if(!card)return;dragging=card.dataset.project;event.dataTransfer.setData('text/plain',dragging);card.classList.add('dragging');});
el('board').addEventListener('dragover',event=>{if(!dragging)return;event.preventDefault();document.querySelectorAll('.lane').forEach(l=>l.classList.toggle('drop-target',l===event.target.closest('[data-phase]')));});
el('board').addEventListener('drop',async event=>{
 event.preventDefault();if(mutating)return;
 const lane=event.target.closest('[data-phase]'),p=state.projects.find(p=>p.code===dragging);
 try{if(lane&&p&&p.phase!==Number(lane.dataset.phase))await update(p.code,{phase:Number(lane.dataset.phase)},p.version);}
 catch(error){storageWarning(error.message);notify(error.message);}finally{dragging=null;renderBoard();}
});

el('board').addEventListener('dragend',()=>{dragging=null;renderBoard();});
el('project-dialog').addEventListener('cancel',event=>{event.preventDefault();close();});
window.addEventListener('beforeunload',event=>{if(dirty||commentDraft.trim()){event.preventDefault();}});
window.addEventListener('portfolio-before-signout',event=>{if(mutating){event.preventDefault();notify('Aguarde a gravação antes de sair.');return;}if((dirty||commentDraft.trim())&&!confirm('Sair sem salvar as alterações pendentes?'))event.preventDefault();});
window.addEventListener('portfolio-signed-out',()=>{
 el('project-dialog').close();selected=null;editing=false;draft=null;dirty=false;commentDraft='';state={schema:2,projects:[],comments:[],history:[],savedAt:null};
 el('project-panel').innerHTML='';el('dialog-title').textContent='';el('dialog-code').textContent='';el('global-comments').innerHTML='';el('board').innerHTML='';
});
async function backgroundRefresh(){if(!mutating&&!editing&&!commentDraft.trim()&&!document.getElementById('app-shell').hidden){try{await api.refresh();}catch(error){storageWarning(error.message);}}}
window.addEventListener('focus',()=>void backgroundRefresh());
setInterval(()=>void backgroundRefresh(),45000);
setView('board');api.boot(applySnapshot).catch(error=>storageWarning(error.message));

})();
