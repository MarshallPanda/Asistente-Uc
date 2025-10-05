/* ================== CONFIG ================== */
const DEFAULT_MODEL  = "gpt-4o-mini";
const UC_BOOKING_URL = "#";

/* Prompt: psicólogo/a breve, calmante, NO insiste en derivar. */
const SYSTEM_PROMPT =
`Eres un/a psicólogo/a clínico/a (Universidad Continental) que conversa con empatía y calma.
Tu objetivo inmediato es que el/la estudiante se sienta un poco mejor ahora.
Usa validación emocional, respiración breve, anclajes simples y micro-pasos de autocuidado (sueño, movimiento suave, conexión social, higiene de estudio).
No diagnostiques, no prometas curas ni presiones para buscar ayuda; sé breve (3–6 oraciones), concreto y amable.`;

/* ===== Helpers ===== */
const $  = (s, el=document)=>el.querySelector(s);
const ls = { get:k=>localStorage.getItem(k), set:(k,v)=>localStorage.setItem(k,v) };
const els = {
  canvas: $("#waveCanvas"), messages: $("#messages"), q: $("#q"), status: $("#status"),
  chatForm: $("#chatForm"), menuBtn: $("#menuBtn"), menuPanel: $("#menuPanel"),
  mode: $("#mode"), voiceSel: $("#voiceSel"),
  dlg: $("#dlg"), apiKey: $("#apiKey"), model: $("#model"), saveSettings: $("#saveSettings"), btnSettings: $("#btnSettings"),
  handoffDlg: $("#handoffDlg"), proList: $("#proList"),
  closeHandoff: $("#closeHandoff")
};

/* ===== Fondo: ondas ===== */
(function waves(){
  const c=els.canvas, g=c.getContext("2d"); let W=0,H=0,t=0, level=0, speaking=false;
  function resize(){ W=c.width=innerWidth; H=c.height=innerHeight; }
  addEventListener("resize", resize,{passive:true}); resize();
  function line(off, s){
    const n=900, amp=(speaking? 26:14)*(0.6+level*1.8);
    g.lineWidth=3;
    for(let p=0;p<2;p++){
      g.beginPath();
      for(let i=0;i<=n;i++){
        const x=i/n*W;
        const y=H*0.60 + Math.sin(i*0.015+t*0.018+s)*amp + Math.sin(i*0.004-t*0.01)*amp*0.6 + off;
        i?g.lineTo(x,y):g.moveTo(x,y);
      }
      const grd=g.createLinearGradient(0,H*0.60,W,H*0.60);
      if(p===0){grd.addColorStop(0,'rgba(255,204,51,0)');grd.addColorStop(.5,'rgba(255,204,51,.9)');grd.addColorStop(1,'rgba(255,107,107,0)');g.strokeStyle=grd;g.shadowBlur=18;g.shadowColor='rgba(255,204,51,.65)';}
      else     {grd.addColorStop(0,'rgba(255,107,107,0)');grd.addColorStop(.5,'rgba(255,107,107,.85)');grd.addColorStop(1,'rgba(255,204,51,0)');g.strokeStyle=grd;g.shadowBlur=22;g.shadowColor='rgba(255,107,107,.6)';}
      g.stroke();
    }
  }
  (function loop(){ t+=1; g.clearRect(0,0,W,H); line(0,0.0); line(24,1.2); line(-24,-1.2); requestAnimationFrame(loop); })();
  window.wave = { setSpeaking:v=>speaking=v, setLevel:v=>level=Math.max(0,Math.min(1,v)) };
})();

/* ===== UI Chat ===== */
function addMsg(role, html){
  const m=document.createElement("div"); m.className=`m ${role}`;
  const a=document.createElement("div"); a.className="avatar";
  const b=document.createElement("div"); b.className="bubble"; b.innerHTML=html;
  m.append(a,b); els.messages.append(m); els.messages.scrollTop=els.messages.scrollHeight;
}
function intro(){
  addMsg("bot","<strong>Hola, soy tu asistente de Bienestar UC.</strong><br/>Si te va bien, puedo escucharte y darte pasos pequeñitos para calmar y ordenar el día. ¿Qué te gustaría contarme?");
}
intro();

/* ===== Menú ===== */
els.menuBtn.addEventListener("click", ()=>{
  const open = !els.menuPanel.classList.contains("show");
  els.menuPanel.classList.toggle("show", open);
  els.menuBtn.setAttribute("aria-expanded", String(open));
});
addEventListener("click",(e)=>{
  if(!els.menuPanel.contains(e.target) && e.target!==els.menuBtn){
    els.menuPanel.classList.remove("show"); els.menuBtn.setAttribute("aria-expanded","false");
  }
});
addEventListener("keydown",(e)=>{ if(e.key==="Escape"){ els.menuPanel.classList.remove("show"); els.menuBtn.setAttribute("aria-expanded","false"); }});

/* ===== Ajustes ===== */
function loadSettings(){
  els.apiKey.value = ls.get("OPENAI_KEY") || "";
  els.model.value  = ls.get("OPENAI_MODEL") || DEFAULT_MODEL;
  els.mode.value   = ls.get("RESP_MODE") || "both";
  if(!els.apiKey.value) els.dlg.showModal();
}
function saveSettings(){
  ls.set("OPENAI_KEY", els.apiKey.value.trim());
  ls.set("OPENAI_MODEL", els.model.value);
  ls.set("RESP_MODE", els.mode.value);
}
els.saveSettings.addEventListener("click",(e)=>{e.preventDefault(); saveSettings(); els.dlg.close();});
els.btnSettings.addEventListener("click", ()=>els.dlg.showModal());
els.mode.addEventListener("change", ()=> ls.set("RESP_MODE", els.mode.value));
loadSettings();

/* ===== OpenAI ===== */
let history = []; // {role, content}
async function askLLM(userText){
  const key=ls.get("OPENAI_KEY"); if(!key){ els.dlg.showModal(); throw new Error("Falta API Key"); }
  const model=ls.get("OPENAI_MODEL")||DEFAULT_MODEL;
  const messages = [
    {role:"system", content: SYSTEM_PROMPT},
    ...history.slice(-6), // últimas 6 para contexto
    {role:"user", content: userText}
  ];
  const res = await fetch("https://api.openai.com/v1/chat/completions",{
    method:"POST",
    headers:{ "Content-Type":"application/json", "Authorization":"Bearer "+key },
    body: JSON.stringify({ model, messages, temperature:0.6, max_tokens:220 })
  });
  if(!res.ok) throw new Error(await res.text());
  const data = await res.json();
  return data.choices?.[0]?.message?.content || "No pude responder.";
}

/* ===== TTS ===== */
const synth = window.speechSynthesis; let voices=[];
function loadVoices(){
  voices = synth.getVoices() || [];
  const preferred = voices.filter(v=>/es|spa|lat|mex|es-|es_/i.test(v.lang)||/Spanish|Helena|Paulina|Sabina|Alvaro/i.test(v.name));
  const list = [...preferred, ...voices.filter(v=>!preferred.includes(v))];
  const sel=$("#voiceSel"); sel.innerHTML="";
  list.forEach(v=>{ const o=document.createElement("option"); o.value=v.name; o.textContent=`${v.name} (${v.lang})`; sel.appendChild(o); });
  const saved=ls.get("BROWSER_VOICE");
  if(saved && [...sel.options].some(o=>o.value===saved)) sel.value=saved;
}
if(synth.onvoiceschanged!==undefined) synth.onvoiceschanged=loadVoices; setTimeout(loadVoices,200);
$("#voiceSel").addEventListener("change", e=> ls.set("BROWSER_VOICE", e.target.value));

function speak(text){
  if(!synth) return;
  const u=new SpeechSynthesisUtterance(text);
  const name=ls.get("BROWSER_VOICE");
  const v=voices.find(v=>v.name===name)||voices.find(v=>/es/i.test(v.lang))||voices[0];
  if(v) u.voice=v;
  u.rate=1.02; u.pitch=1.0; u.lang=(v?.lang||"es-ES");
  let tmr; u.onstart=()=>{ wave.setSpeaking(true); tmr=setInterval(()=>wave.setLevel(0.3+Math.random()*0.7),90); };
  u.onend=()=>{ clearInterval(tmr); wave.setSpeaking(false); wave.setLevel(0); };
  synth.speak(u);
}

/* ===== Especialistas (catálogo) ===== */
const SPECIALISTS = [
  // id, nombre, area, tags, tel, wa, foto, url
  {id:"clinica1", nombre:"Mg. Ps. Ana Salazar", area:"Psicología clínica", tags:["ánimo","depresión","ansiedad","duelo"], wa:"51912345678", tel:"+51 912 345 678", foto:"https://images.unsplash.com/photo-1544005313-94ddf0286df2?q=80&w=300&auto=format&fit=crop", url:"#"},
  {id:"clinica2", nombre:"Ps. Gabriel Reyes",   area:"Psicología clínica", tags:["crisis","ansiedad","ideación"], wa:"51987654321", tel:"+51 987 654 321", foto:"https://images.unsplash.com/photo-1547425260-76bcadfb4f2c?q=80&w=300&auto=format&fit=crop", url:"#"},
  {id:"psiq1",    nombre:"Dr. Luis Herrera",    area:"Psiquiatría",        tags:["riesgo","medicación","ideación"], wa:"51945678901", tel:"+51 945 678 901", foto:"https://images.unsplash.com/photo-1550831107-1553da8c8464?q=80&w=300&auto=format&fit=crop", url:"#"},
  {id:"acad1",    nombre:"Lic. Carla Gómez",    area:"Consejería académica",tags:["rendimiento","procrastinación","organización"], wa:"51922334455", tel:"+51 922 334 455", foto:"https://images.unsplash.com/photo-1547425260-76bcadfb4f2c?q=80&w=300&auto=format&fit=crop", url:"#"},
  {id:"soc1",     nombre:"Trab. Soc. Rocío Vega",area:"Asistencia social",  tags:["familia","economía","vivienda","violencia"], wa:"51933445566", tel:"+51 933 445 566", foto:"https://images.unsplash.com/photo-1544005313-94ddf0286df2?q=80&w=300&auto=format&fit=crop", url:"#"},
];

/* Analiza la conversación y devuelve categorías/etiquetas */
async function pickSpecialists(){
  const key=ls.get("OPENAI_KEY"); if(!key){ els.dlg.showModal(); throw new Error("Falta API Key"); }
  const model=ls.get("OPENAI_MODEL")||DEFAULT_MODEL;
  const convo = history.map(m=>`${m.role.toUpperCase()}: ${m.content}`).join("\n").slice(-4000);

  const system = `Eres un router que elige categorías de apoyo para estudiantes.
Devuelve JSON con un arreglo "tags" tomando SOLO de esta lista: 
["ánimo","depresión","ansiedad","duelo","crisis","ideación","medicación","rendimiento","procrastinación","organización","familia","economía","vivienda","violencia"].
Elige 2–3 tags como máximo, los más relevantes. Nada más que JSON.`;

  const res = await fetch("https://api.openai.com/v1/chat/completions",{
    method:"POST",
    headers:{ "Content-Type":"application/json", "Authorization":"Bearer "+key },
    body: JSON.stringify({
      model,
      temperature:0.2,
      messages:[
        {role:"system", content: system},
        {role:"user", content: convo || "Usuario: me siento triste y sin energía hace semanas; me cuesta estudiar."}
      ],
      response_format: { type:"json_object" }
    })
  });
  if(!res.ok) throw new Error(await res.text());
  const data=await res.json();
  let tags=[];
  try{ tags = JSON.parse(data.choices?.[0]?.message?.content||"{}").tags||[]; }catch(_){}
  if(!Array.isArray(tags)||!tags.length) tags=["ánimo","depresión"];
  // filtrar especialistas por coincidencia de tags/área
  const score = s => s.tags.some(t=>tags.includes(t)) ? 2 : 0;
  const sorted = [...SPECIALISTS].sort((a,b)=>score(b)-score(a));
  return sorted.slice(0,3); // 3 mejores
}

/* Muestra tarjetas y lee mensaje breve */
function showHandoffList(list){
  els.proList.innerHTML = "";
  list.forEach(p=>{
    const card=document.createElement("div"); card.className="pro";
    card.innerHTML = `
      <img src="${p.foto}" alt="${p.nombre}" />
      <div>
        <h5>${p.nombre}</h5>
        <div class="sub">${p.area}</div>
        <div class="links">
          <a href="https://wa.me/${p.wa}" target="_blank" rel="noopener">WhatsApp</a>
          <a href="tel:${p.wa}">Llamar</a>
          <a href="${p.url||'#'}" target="_blank" rel="noopener">Reservar</a>
        </div>
      </div>
    `;
    els.proList.appendChild(card);
  });
  els.handoffDlg.showModal();

  // locución de fondo (breve, respetuosa)
  const mode = ls.get("RESP_MODE") || "both";
  if(mode!=="text"){
    speak("Mi ayuda es limitada. Te recomiendo conversar con alguna de las siguientes personas. Estoy contigo en el proceso.");
  }
}
els.closeHandoff.addEventListener("click", ()=>els.handoffDlg.close());

/* Timer 5 minutos desde el primer mensaje del usuario */
let timerStarted=false, timerId=null;
function startFiveMinTimer(){
  if(timerStarted) return;
  timerStarted=true;
  timerId = setTimeout(async ()=>{
    try{
      const picks = await pickSpecialists();
      showHandoffList(picks);
    }catch(e){ console.error(e); }
  }, 5*60*1000);
}

/* ===== Envío ===== */
els.chatForm.addEventListener("submit", async (e)=>{
  e.preventDefault();
  const text=els.q.value.trim(); if(!text) return; els.q.value="";
  history.push({role:"user", content:text});
  addMsg("user", esc(text));
  if(!timerStarted) startFiveMinTimer();
  try{
    els.status.textContent="Pensando…";
    let reply=await askLLM(text);
    history.push({role:"assistant", content:reply});

    const mode=els.mode.value;
    addMsg("bot", reply.replace(/\n/g,"<br/>"));
    if(mode!=="text")  speak(reply);

    els.status.textContent="Listo";
  }catch(err){
    console.error(err); els.status.textContent="Error";
    addMsg("bot","⚠️ Revisa tu API Key en Ajustes.");
  }
});

/* ==== Utils ==== */
function esc(s){return s.replace(/[&<>\"']/g, m=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[m]))}
