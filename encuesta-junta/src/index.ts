// Encuesta de fechas para la junta de la generación.
// Worker de Cloudflare + D1: sirve la página y guarda los votos.

interface Env {
  DB: D1Database;
}

type Choice = "yes" | "no";
const CHOICES: readonly Choice[] = ["yes", "no"];

// Opciones: cada fin de semana (viernes o sábado) desde el 11 de diciembre de 2026 hasta fines de marzo de 2027.
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
function buildOptions() {
  const out: { key: string; group: string; label: string; short: string }[] = [];
  const fri = new Date(Date.UTC(2026, 11, 11));
  while (fri <= new Date(Date.UTC(2027, 2, 31))) {
    const sat = new Date(fri);
    sat.setUTCDate(sat.getUTCDate() + 1);
    const fm = MONTHS[fri.getUTCMonth()], sm = MONTHS[sat.getUTCMonth()];
    const month = fm[0].toUpperCase() + fm.slice(1);
    out.push({
      key: fri.toISOString().slice(0, 10),
      group: month + " " + fri.getUTCFullYear(),
      label: fm === sm
        ? `Viernes ${fri.getUTCDate()} o sábado ${sat.getUTCDate()} de ${fm}`
        : `Viernes ${fri.getUTCDate()} de ${fm} o sábado ${sat.getUTCDate()} de ${sm}`,
      short: fm === sm ? `${fri.getUTCDate()} y ${sat.getUTCDate()}` : `${fri.getUTCDate()} ${fm.slice(0, 3)} y ${sat.getUTCDate()} ${sm.slice(0, 3)}`,
    });
    fri.setUTCDate(fri.getUTCDate() + 7);
  }
  return out;
}
const OPTIONS = buildOptions();

const WEEKENDS = OPTIONS;
const KEYS = new Set(WEEKENDS.map((w) => w.key));

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

const nameKey = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

async function results(env: Env) {
  const { results: rows } = await env.DB.prepare(
    "SELECT name, choices, comment, updated_at FROM votes ORDER BY updated_at ASC",
  ).all<{ name: string; choices: string; comment: string; updated_at: string }>();
  const voters = rows.map((r) => ({
    name: r.name,
    choices: JSON.parse(r.choices) as Record<string, Choice>,
    comment: r.comment,
    updatedAt: r.updated_at,
  }));
  return { weekends: WEEKENDS, voters };
}

async function vote(req: Request, env: Env) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }
  const b = body as { name?: unknown; choices?: unknown; comment?: unknown };
  const name = typeof b.name === "string" ? b.name.replace(/\s+/g, " ").trim() : "";
  if (name.length < 2 || name.length > 60) return json({ error: "Escribe tu nombre (2 a 60 caracteres)." }, 400);
  const comment = typeof b.comment === "string" ? b.comment.trim().slice(0, 280) : "";
  if (!b.choices || typeof b.choices !== "object") return json({ error: "Faltan tus fechas." }, 400);
  const choices: Record<string, Choice> = {};
  for (const [k, v] of Object.entries(b.choices as Record<string, unknown>)) {
    if (!KEYS.has(k) || !CHOICES.includes(v as Choice)) return json({ error: "Fecha u opción inválida." }, 400);
    choices[k] = v as Choice;
  }
  const picked = Object.keys(choices).filter((k) => choices[k] === "yes");
  if (picked.length !== 1) return json({ error: "Elige una sola fecha." }, 400);
  const single: Record<string, Choice> = { [picked[0]]: "yes" };

  await env.DB.prepare(
    `INSERT INTO votes (name_key, name, choices, comment, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(name_key) DO UPDATE SET name = ?2, choices = ?3, comment = ?4, updated_at = ?5`,
  )
    .bind(nameKey(name), name, JSON.stringify(single), comment, new Date().toISOString())
    .run();
  return json(await results(env));
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/api/results" && req.method === "GET") return json(await results(env));
    if (url.pathname === "/api/vote" && req.method === "POST") return vote(req, env);
    if (url.pathname === "/" || url.pathname === "/index.html")
      return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
    return new Response("No encontrado", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

const PAGE = /* html */ `<!doctype html>
<html lang="es-CL">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Junta Generación 2006 · Colegio Padre Hurtado</title>
<meta name="description" content="Vota qué fecha te acomoda para la junta de la Generación 2006 del Colegio Padre Hurtado.">
<meta property="og:title" content="🎓 Junta Generación 2006 · Colegio Padre Hurtado — ¿Cuándo puedes?">
<meta property="og:description" content="20 años después: vota por el fin de semana que te acomoda.">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🎓</text></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{
  --bg:#fbf6ef; --bg2:#f3e9dc; --card:#ffffff; --ink:#1f1b16; --muted:#6f655a; --line:#e8ddcf;
  --accent:#e0532f; --accent-ink:#fff; --yes:#2f9e6b; --yes-bg:#e3f4ec; --maybe:#d99a1e; --maybe-bg:#fbf0d6;
  --no:#a99d90; --no-bg:#f1ebe4; --s1:#257de0; --s2:#f47230; --s3:#00b894; --s4:#f2a600; --s5:#ee7fac; --shadow:0 1px 2px rgba(60,40,20,.06),0 8px 24px rgba(60,40,20,.08);
}
@media (prefers-color-scheme: dark){
  :root{ --bg:#16130f; --bg2:#1f1a15; --card:#221d18; --ink:#f4ece2; --muted:#b0a395; --line:#3a3129;
    --accent:#ff7a52; --accent-ink:#1a0f0a; --yes:#4cc58e; --yes-bg:#173628; --maybe:#f0b445; --maybe-bg:#3a2d12;
    --no:#8a7e72; --no-bg:#2c251f; --s1:#338ced; --s2:#e76624; --s3:#00a888; --s4:#d28e05; --s5:#e24d8b; --shadow:0 1px 2px rgba(0,0,0,.3),0 8px 24px rgba(0,0,0,.35); }
}
*{box-sizing:border-box}
html,body{margin:0}
body{font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;color:var(--ink);background:var(--bg);
  background-image:radial-gradient(1200px 500px at 10% -10%,color-mix(in srgb,var(--accent) 18%,transparent),transparent 60%),
  radial-gradient(900px 400px at 100% 0%,color-mix(in srgb,var(--maybe) 16%,transparent),transparent 60%);
  background-repeat:no-repeat;line-height:1.5;-webkit-font-smoothing:antialiased}
.wrap{max-width:760px;margin:0 auto;padding:40px 16px 80px}
header{text-align:center;margin-bottom:28px}
.badge{display:inline-flex;gap:8px;align-items:center;font-size:13px;font-weight:600;color:var(--accent);
  background:color-mix(in srgb,var(--accent) 12%,transparent);padding:6px 12px;border-radius:999px}
h1{font-family:Fraunces,Georgia,serif;font-weight:800;font-size:clamp(34px,7vw,54px);line-height:1.05;margin:16px 0 10px;letter-spacing:-.02em}
h1 em{font-style:normal;color:var(--accent)}
.lead{color:var(--muted);font-size:17px;max-width:520px;margin:0 auto}
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow);padding:22px;margin-top:18px}
h2{font-family:Fraunces,Georgia,serif;font-size:24px;margin:0 0 4px;letter-spacing:-.01em}
.sub{color:var(--muted);margin:0 0 16px;font-size:15px}
label.f{display:block;font-weight:600;font-size:14px;margin:0 0 6px}
input[type=text],textarea{width:100%;font:inherit;color:var(--ink);background:var(--bg);border:1.5px solid var(--line);
  border-radius:12px;padding:12px 14px;outline:none;transition:border-color .15s}
input[type=text]:focus,textarea:focus{border-color:var(--accent)}
textarea{resize:vertical;min-height:70px}
.month{font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin:22px 0 8px}
.we{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--line)}
.month+.we{border-top:none}
.we .d{font-weight:600}
.we .d small{display:block;font-weight:500;color:var(--muted);font-size:13px}
.seg{display:flex;background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:3px;flex-shrink:0}
.seg button{font:inherit;font-size:14px;font-weight:600;border:0;background:transparent;color:var(--muted);
  padding:8px 12px;border-radius:9px;cursor:pointer;transition:all .15s;white-space:nowrap}
.seg button[aria-pressed=true][data-v=yes]{background:var(--yes);color:#fff}
.opts{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.opt{font:inherit;text-align:left;border:1.5px solid var(--line);background:var(--bg);color:var(--ink);border-radius:14px;
  padding:12px 14px;cursor:pointer;transition:all .15s;display:flex;align-items:center;gap:10px}
.opt:hover{border-color:color-mix(in srgb,var(--yes) 55%,var(--line))}
.opt .r{width:18px;height:18px;border-radius:50%;border:2px solid var(--line);flex-shrink:0;transition:all .15s}
.opt b{display:block;font-size:17px;white-space:nowrap}
.opt small{display:block;color:var(--muted);font-size:12px}
.opt[aria-checked=true]{background:var(--yes);border-color:var(--yes);color:#fff}
.opt[aria-checked=true] small{color:#fff;opacity:.85}
.opt[aria-checked=true] .r{border-color:#fff;background:#fff;box-shadow:inset 0 0 0 4px var(--yes)}
.sel{margin-top:14px;font-size:15px;text-align:center;color:var(--muted)} .sel b{color:var(--ink)}
.none{font-size:13px;color:var(--muted);padding:12px 0;border-top:1px solid var(--line)}
.pick{font:inherit;font-size:15px;font-weight:700;border:1.5px solid var(--line);background:var(--bg);color:var(--muted);padding:9px 18px;border-radius:12px;cursor:pointer;white-space:nowrap;transition:all .15s}
.pick[aria-pressed=true]{background:var(--yes);border-color:var(--yes);color:#fff}
.we.on .d{color:var(--yes)}
.quick{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.chip{font:inherit;font-size:13px;font-weight:600;border:1px solid var(--line);background:var(--bg);color:var(--muted);
  padding:6px 12px;border-radius:999px;cursor:pointer}
.chip:hover{color:var(--ink)} a.chip{text-decoration:none}
.btn{display:block;width:100%;font:inherit;font-weight:700;font-size:17px;border:0;border-radius:14px;padding:15px;
  background:var(--accent);color:var(--accent-ink);cursor:pointer;margin-top:20px;transition:transform .1s,filter .15s}
.btn:hover{filter:brightness(1.05)} .btn:active{transform:scale(.99)} .btn:disabled{opacity:.6;cursor:wait}
.msg{margin-top:12px;font-size:15px;font-weight:500;min-height:1.5em;text-align:center}
.msg.err{color:var(--accent)} .msg.ok{color:var(--yes)}
.best{display:flex;gap:14px;align-items:center;background:linear-gradient(135deg,color-mix(in srgb,var(--yes) 16%,var(--card)),var(--card));
  border:1px solid color-mix(in srgb,var(--yes) 35%,var(--line));border-radius:16px;padding:16px;margin-bottom:8px}
.best .ic{font-size:30px}
.best b{font-size:18px} .best span{color:var(--muted);font-size:14px;display:block}
.row{padding:12px 0;border-top:1px solid var(--line)}
.row:first-of-type{border-top:none}
.row .top{display:flex;justify-content:space-between;gap:8px;font-weight:600;font-size:15px}
.row .top .n{color:var(--muted);font-weight:500;font-size:14px;white-space:nowrap}
.bar{display:flex;height:10px;border-radius:99px;background:var(--no-bg);overflow:hidden;margin:8px 0 6px}
.bar i{display:block;height:100%;transition:width .5s ease}
.bar .y{background:var(--yes)} .bar .m{background:var(--maybe)}
.who{font-size:13px;color:var(--muted)}
.who .y{color:var(--yes);font-weight:600} .who .m{color:var(--maybe);font-weight:600}
.legend{display:flex;gap:16px;font-size:13px;color:var(--muted);margin-bottom:6px}
.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.people{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
.person{background:var(--bg);border:1px solid var(--line);border-radius:999px;padding:5px 12px;font-size:14px}
.notes{margin-top:14px} .note{font-size:14px;padding:10px 12px;background:var(--bg);border-radius:12px;margin-top:8px}
.note b{display:block;font-size:13px}
.share{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap;justify-content:center}
.share .chip{font-size:14px;padding:8px 14px}
.empty{color:var(--muted);text-align:center;padding:20px 0}
footer{text-align:center;color:var(--muted);font-size:13px;margin-top:30px}
@media (max-width:520px){
  .we{flex-direction:column;align-items:stretch;gap:8px}
  .pick{width:100%}
  .card{padding:18px;border-radius:18px}
}
.hero{text-align:center;padding:28px 20px;background:linear-gradient(160deg,color-mix(in srgb,var(--accent) 14%,var(--card)),var(--card) 70%);
  border:1px solid color-mix(in srgb,var(--accent) 30%,var(--line))}
.hero .k{font-size:13px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--accent)}
.hero .trophy{font-size:52px;line-height:1;margin:10px 0 4px}
.hero .big{font-family:Fraunces,Georgia,serif;font-weight:800;font-size:clamp(30px,7.5vw,46px);line-height:1.08;letter-spacing:-.02em;margin:6px 0 10px}
.hero .big .or{display:block;font-family:Inter,system-ui,sans-serif;font-size:15px;font-weight:600;color:var(--muted);letter-spacing:0;margin:6px 0}
.hero .meta{color:var(--muted);font-size:16px}
.hero .meta b{color:var(--ink)}
.hero .pct{display:inline-block;margin-top:14px;font-weight:700;font-size:15px;background:var(--card);border:1px solid var(--line);border-radius:999px;padding:6px 14px}
.chart{display:flex;gap:22px;align-items:center;margin:6px 0 10px}
.donut{position:relative;width:220px;height:220px;flex-shrink:0}
.donut svg{width:100%;height:100%;display:block;transform:rotate(-90deg)}
.donut circle.seg{fill:none;stroke-width:38;transition:stroke-width .15s,opacity .15s;cursor:pointer}
.donut circle.seg.dim{opacity:.35}
.donut circle.seg.hi{stroke-width:44}
.donut .pl{position:absolute;transform:translate(-50%,-50%);font-size:13px;font-weight:800;color:#fff;pointer-events:none;
  text-shadow:0 1px 2px rgba(0,0,0,.55),0 0 1px rgba(0,0,0,.6);transition:opacity .15s}
.donut .pl.dim{opacity:.35}
.donut .c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none}
.donut .c b{font-family:Fraunces,Georgia,serif;font-size:38px;line-height:1}
.donut .c span{font-size:13px;color:var(--muted);text-align:center;max-width:110px;line-height:1.3;margin-top:4px}
.lg{list-style:none;margin:0;padding:0;flex:1;min-width:0}
.lg li{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:10px;cursor:default;font-size:14px}
.lg li.hi{background:var(--bg)}
.lg .sw{width:12px;height:12px;border-radius:4px;flex-shrink:0}
.lg .t{flex:1;min-width:0}
.lg .v{font-weight:700;white-space:nowrap}
.lg .v small{font-weight:500;color:var(--muted)}
.dot{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:8px;vertical-align:0}
@media (max-width:560px){.chart{flex-direction:column}.lg{width:100%}}
</style>
</head>
<body>
<main class="wrap">
  <header>
    <span class="badge">🎓 Colegio Padre Hurtado · Generación 2006</span>
    <h1>20 años después,<br>¿cuándo nos <em>juntamos</em>?</h1>
    <p class="lead">Vota por el fin de semana que más te acomoda, de aquí a marzo. Gana la fecha con más votos.</p>
  </header>

  <section class="card hero" id="winner" aria-live="polite"></section>

  <section class="card" id="form-card">
    <h2>Tu voto</h2>
    <p class="sub">Elige <b>un</b> fin de semana (viernes o sábado). Si ya votaste, escribe el mismo nombre y tu voto se cambia.</p>
    <label class="f" for="name">Tu nombre</label>
    <input type="text" id="name" maxlength="60" autocomplete="name" placeholder="Ej: Camila Rojas">
    <div id="weekends" role="radiogroup" aria-label="Fin de semana"></div>
    <div class="sel" id="sel"></div>
    <label class="f" for="comment" style="margin-top:18px">Comentario (opcional)</label>
    <textarea id="comment" maxlength="280" placeholder="Ej: prefiero el viernes, el sábado trabajo…"></textarea>
    <button class="btn" id="send">Guardar mi voto</button>
    <div class="msg" id="msg" role="status"></div>
  </section>

  <section class="card" id="results">
    <h2>Resultados</h2>
    <p class="sub" id="count">Cargando…</p>
    <div id="res"></div>
    <div class="share">
      <button class="chip" type="button" id="copy">🔗 Copiar link</button>
      <a class="chip" id="wa" target="_blank" rel="noopener">💬 Compartir por WhatsApp</a>
    </div>
  </section>
  <footer>Hecho con cariño para la Generación 2006 del Padre Hurtado 💛</footer>
</main>

<script>
const $=s=>document.querySelector(s);
let WEEKENDS=[], voters=[], choices={};
function label(w){return w.label}
function el(tag,attrs,...kids){const e=document.createElement(tag);for(const k in attrs||{}){if(k==="class")e.className=attrs[k];else e.setAttribute(k,attrs[k])}
  for(const c of kids){if(c!=null)e.append(c)}return e}

function renderForm(){
  const box=$("#weekends");box.innerHTML="";let group="",grid=null;
  const sel=Object.keys(choices).find(k=>choices[k]==="yes");
  for(const w of WEEKENDS){
    if(w.group!==group){group=w.group;box.append(el("div",{class:"month"},group));grid=el("div",{class:"opts"});box.append(grid)}
    const on=sel===w.key;
    const b=el("button",{type:"button",class:"opt",role:"radio","aria-checked":String(on),"aria-label":label(w)},
      el("span",{class:"r"}),el("span",null,el("b",null,w.short),el("small",null,"viernes o sábado")));
    b.onclick=()=>{choices={[w.key]:"yes"};renderForm()};
    grid.append(b)}
  const s=WEEKENDS.find(w=>w.key===sel);
  $("#sel").innerHTML="";
  $("#sel").append(s?el("span",null,"Tu voto: ",el("b",null,label(s))):"Toca un fin de semana para elegirlo.");
}

const COLORS=["var(--s1)","var(--s2)","var(--s3)","var(--s4)","var(--s5)"];
const SVGNS="http://www.w3.org/2000/svg";
const pl=(n,one,many)=>n+" "+(n===1?one:many);

function renderWinner(stats,n){
  const box=$("#winner");box.innerHTML="";
  const max=Math.max(0,...stats.map(s=>s.y.length));
  if(!n||!max){box.append(el("div",{class:"k"},"Fecha ganadora"),el("div",{class:"trophy"},"🗳️"),
    el("div",{class:"big"},"Aún no hay votos"),el("div",{class:"meta"},"Vota abajo y comparte el link con la generación."));return}
  const top=stats.filter(s=>s.y.length===max);
  const big=el("div",{class:"big"});
  top.forEach((s,i)=>{if(i)big.append(el("span",{class:"or"},"empatada con"));big.append(label(s.w))});
  box.append(el("div",{class:"k"},top.length>1?"Empate por ahora":"Va ganando"),el("div",{class:"trophy"},"🏆"),big,
    el("div",{class:"meta"},el("b",null,pl(max,"voto","votos"))," de "+n+(top.length>1?" cada una":"")),
    el("div",{class:"pct"},Math.round(max/n*100)+"% de los votos"));
}

function renderDonut(all,n){
  const ranked=all.filter(s=>s.y.length).sort((a,b)=>b.y.length-a.y.length);
  let stats=ranked;
  if(ranked.length>6){const rest=ranked.slice(5);
    stats=[...ranked.slice(0,5),{other:true,w:{label:"Otras "+rest.length+" fechas"},y:rest.flatMap(s=>s.y)}]}
  const colorOf=(s,i)=>s.other?"var(--no)":COLORS[i];
  const total=stats.reduce((t,s)=>t+s.y.length,0);
  const R=81,C=2*Math.PI*R;
  const svg=document.createElementNS(SVGNS,"svg");svg.setAttribute("viewBox","0 0 220 220");
  svg.setAttribute("role","img");svg.setAttribute("aria-label","Distribución de votos por fecha");
  const bg=document.createElementNS(SVGNS,"circle");
  for(const [k,v] of [["cx",110],["cy",110],["r",R],["fill","none"],["stroke","var(--no-bg)"],["stroke-width",38]])bg.setAttribute(k,v);
  svg.append(bg);
  const legend=el("ul",{class:"lg"});
  const segs=[],items=[],labels=[];
  const pct=s=>total?Math.round(s.y.length/total*100):0;
  const center=el("div",{class:"c"});
  const setCenter=(i)=>{center.innerHTML="";
    if(i==null){center.append(el("b",null,String(n)),el("span",null,n===1?"persona votó":"personas votaron"))}
    else{const s=stats[i];center.append(el("b",null,(total?Math.round(s.y.length/total*100):0)+"%"),el("span",null,pl(s.y.length,"voto","votos")))}};
  const focus=(i)=>{segs.forEach((c,j)=>{if(!c)return;c.classList.toggle("hi",i===j);c.classList.toggle("dim",i!=null&&i!==j)});
    items.forEach((li,j)=>li.classList.toggle("hi",i===j));labels.forEach((l,j)=>{if(l)l.classList.toggle("dim",i!=null&&i!==j)});setCenter(i)};
  const live=stats.filter(s=>s.y.length).length;
  let off=0;
  stats.forEach((s,i)=>{
    const len=total?s.y.length/total*C:0;
    if(len>0){const c=document.createElementNS(SVGNS,"circle");
      const gap=live>1?2:0;
      for(const [k,v] of [["cx",110],["cy",110],["r",R],["class","seg"],["stroke",colorOf(s,i)],
        ["stroke-dasharray",Math.max(len-gap,0.5)+" "+C],["stroke-dashoffset",-off]])c.setAttribute(k,v);
      const t=document.createElementNS(SVGNS,"title");t.textContent=label(s.w)+": "+pl(s.y.length,"voto","votos");c.append(t);
      c.addEventListener("mouseenter",()=>focus(i));c.addEventListener("mouseleave",()=>focus(null));
      c.addEventListener("click",()=>focus(i));
      svg.append(c);segs[i]=c;
      if(pct(s)>=5){const a=(off+len/2)/C*2*Math.PI;
        const lb=el("span",{class:"pl",style:"left:"+((110+R*Math.sin(a))/220*100)+"%;top:"+((110-R*Math.cos(a))/220*100)+"%"},pct(s)+"%");
        labels[i]=lb}
      off+=len}
    const li=el("li",null,el("span",{class:"sw",style:"background:"+colorOf(s,i)}),el("span",{class:"t"},label(s.w)),
      el("span",{class:"v"},String(s.y.length),el("small",null," · "+(total?Math.round(s.y.length/total*100):0)+"%")));
    li.addEventListener("mouseenter",()=>focus(i));li.addEventListener("mouseleave",()=>focus(null));
    legend.append(li);items[i]=li});
  setCenter(null);
  return el("div",{class:"chart"},el("div",{class:"donut"},svg,center,...labels.filter(Boolean)),legend);
}

function renderResults(){
  const n=voters.length;
  const stats=WEEKENDS.map(w=>({w,y:voters.filter(v=>v.choices[w.key]==="yes").map(v=>v.name)}));
  renderWinner(stats,n);
  $("#count").textContent=n===0?"Aún nadie vota. ¡Sé la primera persona!":(n===1?"1 persona ha votado.":n+" personas han votado.")+" Cada persona tiene un voto.";
  const res=$("#res");res.innerHTML="";if(!n){return}
  res.append(renderDonut(stats,n));
  res.append(el("div",{class:"month"},"Votos por fecha"));
  const voted=stats.filter(s=>s.y.length).sort((a,b)=>b.y.length-a.y.length);
  for(const s of voted){
    const bar=el("div",{class:"bar"},el("i",{style:"background:var(--yes);width:"+(s.y.length/n*100)+"%"}));
    res.append(el("div",{class:"row"},el("div",{class:"top"},el("span",null,label(s.w)),
      el("span",{class:"n"},pl(s.y.length,"voto","votos"))),bar,el("div",{class:"who"},s.y.join(", "))))}
  const empty=stats.length-voted.length;
  if(empty)res.append(el("div",{class:"none"},empty===1?"1 fecha sin votos todavía.":empty+" fechas sin votos todavía."));
  const withNotes=voters.filter(v=>v.comment);
  if(withNotes.length){const box=el("div",{class:"notes"},el("div",{class:"month"},"Comentarios"));
    for(const v of withNotes)box.append(el("div",{class:"note"},el("b",null,v.name),v.comment));res.append(box)}
}

function loadMine(){
  const nm=(localStorage.getItem("junta-name")||"");if(!nm)return;
  $("#name").value=nm;
  const key=s=>s.normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase().replace(/\\s+/g," ").trim();
  const mine=voters.find(v=>key(v.name)===key(nm));
  if(mine){choices={...mine.choices};$("#comment").value=mine.comment||"";
    $("#msg").className="msg ok";$("#msg").textContent="Ya votaste. Puedes cambiar tu voto cuando quieras."}
}

async function load(){
  try{const r=await fetch("/api/results");const d=await r.json();WEEKENDS=d.weekends;voters=d.voters}
  catch{$("#count").textContent="No se pudieron cargar los resultados."}
  try{loadMine()}catch{}
  renderForm();renderResults();
}


$("#send").onclick=async()=>{
  const msg=$("#msg"),btn=$("#send");const name=$("#name").value.trim();
  if(name.length<2){msg.className="msg err";msg.textContent="Escribe tu nombre primero.";$("#name").focus();return}
  const pick=Object.keys(choices).find(k=>choices[k]==="yes"&&WEEKENDS.some(w=>w.key===k));
  if(!pick){msg.className="msg err";msg.textContent="Elige un fin de semana.";return}
  const payload={name,comment:$("#comment").value,choices:{[pick]:"yes"}};
  btn.disabled=true;msg.className="msg";msg.textContent="Guardando…";
  try{const r=await fetch("/api/vote",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
    const d=await r.json();if(!r.ok)throw new Error(d.error||"Error");
    voters=d.voters;try{localStorage.setItem("junta-name",name)}catch{}
    msg.className="msg ok";msg.textContent="¡Listo, "+name.split(" ")[0]+"! Tu voto quedó guardado 🎉";renderResults();
    $("#results").scrollIntoView({behavior:"smooth"})}
  catch(e){msg.className="msg err";msg.textContent=e.message||"No se pudo guardar. Intenta de nuevo."}
  finally{btn.disabled=false}
};

const url=location.origin;
$("#wa").href="https://wa.me/?text="+encodeURIComponent("🎓 ¡Junta Generación 2006 del Padre Hurtado! Vota qué fecha te acomoda: "+url);
$("#copy").onclick=async()=>{try{await navigator.clipboard.writeText(url);$("#copy").textContent="✓ Link copiado"}catch{prompt("Copia el link:",url)}};
load();
</script>
</body>
</html>`;
