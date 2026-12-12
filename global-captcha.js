(() => {
  "use strict";
  if (window.__cashflowGlobalCaptchaInstalled) return;
  window.__cashflowGlobalCaptchaInstalled = true;
  const KEY = "cashflow_global_captcha_ok";
  const SITE_KEY = "0x4AAAAAAGrsAQ9HypQr7nns";
  let widgetId = null, token = null, pending = null, busy = false;
  const style = document.createElement("style");
  style.textContent = `
  #cfGlobalCaptcha{position:fixed;inset:0;z-index:2147483000;display:none;align-items:center;justify-content:center;padding:20px;background:#020817d9;backdrop-filter:blur(8px)}
  #cfGlobalCaptcha.open{display:flex}
  #cfGlobalCaptcha .panel{width:min(100%,520px);padding:26px 22px;border:1px solid #21c8ee;border-radius:24px;background:linear-gradient(145deg,#102d50,#06162d);color:#eaf5ff;text-align:center;box-shadow:0 20px 70px #0009}
  #cfGlobalCaptcha h2{color:#27d8f4;margin:0 0 12px;font-size:23px}
  #cfGlobalCaptcha p{color:#b9d1eb;line-height:1.5}
  #cfGlobalCaptcha .widget{display:flex;justify-content:center;margin:20px 0;min-height:65px}
  #cfGlobalCaptcha button{border:0;border-radius:28px;padding:13px 24px;background:linear-gradient(90deg,#087dff,#08b8c8);color:white;font-weight:700;font-size:16px}
  #cfGlobalCaptcha button:disabled{opacity:.45}
  #cfGlobalCaptcha .status{min-height:24px;color:#ffb3bd;font-size:14px}`;
  document.head.appendChild(style);
  const overlay=document.createElement("div");
  overlay.id="cfGlobalCaptcha";
  overlay.innerHTML='<div class="panel" role="dialog" aria-modal="true"><div style="font-size:38px;margin-bottom:8px">🛡️</div><h2>Проверка безопасности</h2><p>Подтвердите, что вы не робот, чтобы пользоваться кнопками сайта.</p><div class="widget" id="cfGlobalWidget"></div><button id="cfGlobalContinue" disabled>Продолжить</button><div class="status" id="cfGlobalStatus" aria-live="polite"></div></div>';
  document.body.appendChild(overlay);
  const continueBtn=overlay.querySelector("#cfGlobalContinue");
  const status=overlay.querySelector("#cfGlobalStatus");
  function open(target){pending=target;token=null;status.textContent="";continueBtn.disabled=true;overlay.classList.add("open");
    const render=()=>{if(!window.turnstile||widgetId!==null)return;widgetId=window.turnstile.render("#cfGlobalWidget",{sitekey:SITE_KEY,callback:t=>{token=t;continueBtn.disabled=false;},'expired-callback':()=>{token=null;continueBtn.disabled=true;},'error-callback':()=>{status.textContent="Не удалось загрузить CAPTCHA. Обновите страницу.";}});};
    if(window.turnstile)render();else if(!document.querySelector('script[data-cf-global]')){const sc=document.createElement("script");sc.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";sc.async=true;sc.defer=true;sc.dataset.cfGlobal="1";sc.onload=render;document.head.appendChild(sc);}
  }
  document.addEventListener("click",e=>{
    const button=e.target.closest("button,[role='button'],input[type='button'],input[type='submit']");
    if(!button||button.closest("#cfGlobalCaptcha")||window.sessionStorage.getItem(KEY)==="1")return;
    e.preventDefault();e.stopImmediatePropagation();open(button);
  },true);
  document.addEventListener("submit",e=>{
    if(window.sessionStorage.getItem(KEY)==="1")return;
    e.preventDefault();e.stopImmediatePropagation();open(e.submitter||e.target.querySelector("button"));
  },true);
  continueBtn.addEventListener("click",async()=>{
    if(!token||busy)return;busy=true;continueBtn.disabled=true;status.textContent="Проверяем...";
    try{
      const response=await fetch("/api/verify-action",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token})});
      const data=await response.json();
      if(!response.ok||!data.success)throw new Error(data.message||"Проверка не пройдена.");
      window.sessionStorage.setItem(KEY,"1");overlay.classList.remove("open");
      if(pending&&pending.isConnected){const target=pending;pending=null;target.click();}
    }catch(err){status.textContent=err.message||"Ошибка проверки.";token=null;if(window.turnstile&&widgetId!==null)window.turnstile.reset(widgetId);}
    finally{busy=false;continueBtn.disabled=!token;}
  });
})();