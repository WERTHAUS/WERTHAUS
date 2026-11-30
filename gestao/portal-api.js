(()=>{
 'use strict';
 let client=null,callback=null,busy=0;
 const login=document.getElementById('portal-login'),app=document.getElementById('app-shell');
 const message=document.getElementById('login-message'),button=document.getElementById('request-access');
 function showMessage(text,error=false){message.textContent=text;message.setAttribute('role',error?'alert':'status');message.classList.toggle('login-error',error);}
 function lock(){app.hidden=true;login.hidden=false;document.getElementById('board').innerHTML='';window.dispatchEvent(new Event('portfolio-signed-out'));}
 function report(error){return new Error(error?.message||'Não foi possível acessar o portfólio. Tente novamente.');}
 async function rpc(name,args={}){if(!client)throw new Error('A área de gestão ainda não foi ativada.');const{data,error}=await client.rpc(name,args);if(error)throw report(error);return data;}
 async function refresh(){const data=await rpc('wh_portfolio_snapshot');if(callback)callback(data);app.hidden=false;login.hidden=true;return data;}
 window.WhPortfolioAPI={
  async boot(onSnapshot){
   callback=onSnapshot;
   const config=window.WH_PORTFOLIO_CONFIG;
   if(!config?.supabaseUrl||!config.publishableKey){showMessage('A área de gestão está em preparação. O acesso será liberado após a configuração do armazenamento privado.');button.disabled=true;return;}
   if(!window.supabase?.createClient){showMessage('Não foi possível carregar o serviço de acesso. Recarregue a página.',true);button.disabled=true;return;}
   client=window.supabase.createClient(config.supabaseUrl,config.publishableKey,{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true,storageKey:'werthaus_portfolio_session'}});
   client.auth.onAuthStateChange((event,session)=>{
    if(!session){lock();return;}
    if(event==='SIGNED_IN'||event==='TOKEN_REFRESHED')setTimeout(()=>refresh().catch(error=>{lock();showMessage(error.message,true);}),0);
   });
   const{data,error}=await client.auth.getSession();
   if(error){showMessage(error.message,true);return;}
   if(data.session){try{await refresh();}catch(error){lock();showMessage(error.message,true);}}
  },
  refresh,
  update(code,version,patch){return rpc('wh_portfolio_update_project',{p_code:code,p_expected_version:version,p_patch:patch});},
  addComment(code,field,content){return rpc('wh_portfolio_add_comment',{p_code:code,p_field:field,p_content:content});},
  setCommentState(id,state){return rpc('wh_portfolio_set_comment_state',{p_id:id,p_state:state});},
  async signOut(){if(client){const{error}=await client.auth.signOut();if(error)throw report(error);}lock();},
 };
 document.getElementById('login-form').addEventListener('submit',async event=>{
  event.preventDefault();if(!client||busy)return;busy++;button.disabled=true;showMessage('Solicitando seu link de acesso...');
  try{
   const{error}=await client.auth.signInWithOtp({email:document.getElementById('login-email').value.trim(),options:{shouldCreateUser:true,emailRedirectTo:new URL('./',window.location.href).href}});
   if(error)throw report(error);showMessage('Confira seu e-mail e abra o link de acesso. Apenas contas autorizadas podem consultar os projetos.');
  }catch(error){showMessage(error.message,true);}finally{busy--;button.disabled=false;}
 });
 document.getElementById('sign-out').addEventListener('click',()=>{const event=new Event('portfolio-before-signout',{cancelable:true});if(window.dispatchEvent(event))window.WhPortfolioAPI.signOut().catch(error=>showMessage(error.message,true));});
})();
