(() => {
  "use strict";
  if (window.__cashflowGlobalCaptchaInstalled) return;
  window.__cashflowGlobalCaptchaInstalled = true;
  const KEY = "cashflow_global_captcha_ok_v20";
  const SITE_KEY = "0x4AAAAAAGrsAQ9HypQr7nns";
  let widgetId = null, token = null, pending = null, busy = false, community = null;
  const style = document.createElement("style");
  style.textContent = `
  #cfGlobalCaptcha{position:fixed;inset:0;z-index:2147483000;display:none;align-items:center;justify-content:center;padding:18px;background:#020817eF;backdrop-filter:blur(8px);overflow:auto}
  #cfGlobalCaptcha.open{display:flex}#cfGlobalCaptcha .panel{width:min(100%,520px);max-height:94vh;overflow:auto;padding:26px 22px;border:1px solid #21c8ee;border-radius:24px;background:linear-gradient(145deg,#102d50,#06162d);color:#eaf5ff;text-align:center;box-shadow:0 20px 70px #0009}
  #cfGlobalCaptcha h2{color:#27d8f4;margin:0 0 12px;font-size:23px}#cfGlobalCaptcha p{color:#b9d1eb;line-height:1.5}
  #cfGlobalCaptcha .field{text-align:left;margin:12px 0}#cfGlobalCaptcha label{display:block;margin:0 0 7px;color:#c9e2f8}#cfGlobalCaptcha input{box-sizing:border-box;width:100%;padding:14px 16px;border:1px solid #3985b5;border-radius:14px;background:#06172e;color:#fff;font-size:17px}
  #cfGlobalCaptcha .widget{display:flex;justify-content:center;margin:20px 0;min-height:65px}#cfGlobalCaptcha button{border:0;border-radius:28px;padding:13px 24px;background:linear-gradient(90deg,#087dff,#08b8c8);color:white;font-weight:700;font-size:16px;cursor:pointer}#cfGlobalCaptcha button:disabled{opacity:.45}
  #cfGlobalCaptcha .status{min-height:24px;color:#ffb3bd;font-size:14px}#cfGlobalCaptcha .close{float:right;background:#ffffff18;padding:5px 13px;font-size:24px}`;
  document.head.appendChild(style);
  const overlay=document.createElement("div"); overlay.id="cfGlobalCaptcha";
  overlay.innerHTML=`<div class="panel" role="dialog" aria-modal="true" aria-labelledby="cfGlobalTitle"><button class="close" type="button" id="cfGlobalClose" aria-label="Закрыть">×</button><div style="font-size:38px;margin-bottom:8px">🛡️</div><h2 id="cfGlobalTitle">Проверка безопасности</h2><p id="cfGlobalDescription">Подтвердите, что вы не робот, чтобы продолжить.</p><div id="cfGlobalNames" hidden><div class="field"><label for="cfGlobalFirst">Имя</label><input id="cfGlobalFirst" autocomplete="given-name" maxlength="40"></div><div class="field"><label for="cfGlobalLast">Фамилия</label><input id="cfGlobalLast" autocomplete="family-name" maxlength="50"></div></div><div class="widget" id="cfGlobalWidget"></div><button id="cfGlobalContinue" disabled>Продолжить</button><div class="status" id="cfGlobalStatus" aria-live="polite"></div></div>`;
  document.body.appendChild(overlay);
  const $=sel=>overlay.querySelector(sel), btn=$("#cfGlobalContinue"), status=$("#cfGlobalStatus"), names=$("#cfGlobalNames"), first=$("#cfGlobalFirst"), last=$("#cfGlobalLast");
  const isCommunity=k=>["chat","besedka","info"].includes(k);
  function validNames(){
    const a=first.value.normalize("NFC").trim(), b=last.value.normalize("NFC").trim();
    if(!a||!b||a.length<2||b.length<2) return false;
    if(!/^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u.test(a)||!/^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u.test(b)) return false;
    const scripts=x=>({latin:/\p{Script=Latin}/u.test(x),cyr:/\p{Script=Cyrillic}/u.test(x)});
    const sa=scripts(a), sb=scripts(b);
    return (sa.latin!==sa.cyr)&&(sb.latin!==sb.cyr)&&sa.latin===sb.latin;
  }
  function loadTurnstile(done){
    if(window.turnstile){done();return;}
    let sc=document.querySelector('script[data-cf-global]');
    if(!sc){sc=document.createElement("script");sc.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";sc.async=true;sc.defer=true;sc.dataset.cfGlobal="1";document.head.appendChild(sc);}
    sc.addEventListener("load",done,{once:true});
    sc.addEventListener("error",()=>{status.textContent="Не удалось загрузить Cloudflare CAPTCHA. Проверьте соединение.";},{once:true});
  }
  function renderCaptcha(){
    if(widgetId!==null&&window.turnstile){try{window.turnstile.reset(widgetId);return;}catch(_){widgetId=null;}}
    loadTurnstile(()=>{if(!overlay.classList.contains("open")||widgetId!==null)return;try{widgetId=window.turnstile.render("#cfGlobalWidget",{sitekey:SITE_KEY,theme:"dark",callback:t=>{token=t;update();},"expired-callback":()=>{token=null;update();},"error-callback":()=>{token=null;status.textContent="Ошибка загрузки CAPTCHA. Попробуйте ещё раз.";update();}});}catch(e){status.textContent="Не удалось запустить CAPTCHA.";}});
  }
  function update(){btn.disabled=busy||(community?(!validNames()||(!sessionStorage.getItem(KEY)&&!token)):!token);}
  function open(target,key){pending=target||null;community=isCommunity(key)?key:null;token=null;status.textContent="";names.hidden=!community;first.value="";last.value="";$("#cfGlobalDescription").textContent=community?"Укажите имя и фамилию для подачи заявки в сообщество.":"Подтвердите, что вы не робот, чтобы продолжить.";
    $("#cfGlobalWidget").style.display=sessionStorage.getItem(KEY)==="1"?"none":"flex";overlay.classList.add("open");
    if(sessionStorage.getItem(KEY)!=="1")renderCaptcha();else update();
  }
  function close(){overlay.classList.remove("open");pending=null;community=null;token=null;}
  $("#cfGlobalClose").addEventListener("click",close);
  document.addEventListener("click",e=>{
    const target=e.target.closest("a[href],button,[role='button'],input[type='button'],input[type='submit']");
    if(!target||target.closest("#cfGlobalCaptcha")||e.defaultPrevented)return;
    if(target.matches("a[download],a[target='_blank'][data-no-captcha]"))return;
    if(sessionStorage.getItem(KEY)==="1"&&!target.matches(".telegram-protected-link"))return;
    e.preventDefault();e.stopImmediatePropagation();open(target,target.dataset.community);
  },true);
  document.addEventListener("submit",e=>{if(sessionStorage.getItem(KEY)==="1")return;e.preventDefault();e.stopImmediatePropagation();open(e.submitter||e.target.querySelector("button"),null);},true);
  [first,last].forEach(el=>el.addEventListener("input",update));
  btn.addEventListener("click",async()=>{
    if(busy)return; if(community&&!validNames()){status.textContent="Проверьте имя и фамилию.";return;}
    if(!community&& !token)return;
    busy=true;update();status.textContent="Проверяем...";
    try{
      let response,data;
      if(community&&sessionStorage.getItem(KEY)==="1"){
        response=await fetch("/api/community-link",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({community,firstName:first.value.trim(),lastName:last.value.trim()})});
      } else {
        const body=community?{token,community,firstName:first.value.trim(),lastName:last.value.trim()}:{token};
        response=await fetch(community?"/api/verify":"/api/verify-action",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      }
      data=await response.json().catch(()=>({}));if(!response.ok||!data.success)throw new Error(data.message||"Проверка не пройдена.");
      sessionStorage.setItem(KEY,"1");
      if(community){if(!data.link)throw new Error("Ссылка Telegram не получена.");location.assign(data.link);return;}
      const target=pending;close();if(target&&target.isConnected){if(target.tagName==="A"&&target.href&&target.getAttribute("href")!=="#")location.assign(target.href);else target.click();}
    }catch(err){status.textContent=err.message||"Ошибка проверки.";token=null;if(window.turnstile&&widgetId!==null&&sessionStorage.getItem(KEY)!=="1"){try{window.turnstile.reset(widgetId);}catch(_){}}}
    finally{busy=false;update();}
  });
})();
