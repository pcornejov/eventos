// Encuesta de fechas para la junta de la generación.
// Worker de Cloudflare + D1: sirve la página y guarda los votos.

interface Env {
  DB: D1Database;
}

type Choice = "yes" | "maybe" | "no";
const CHOICES: readonly Choice[] = ["yes", "maybe", "no"];

// Fines de semana (clave = sábado, ISO) de diciembre 2026 y enero 2027.
function weekends(): { key: string; sat: string; sun: string }[] {
  const out: { key: string; sat: string; sun: string }[] = [];
  const d = new Date(Date.UTC(2026, 11, 1));
  const end = new Date(Date.UTC(2027, 0, 31));
  while (d.getUTCDay() !== 6) d.setUTCDate(d.getUTCDate() + 1);
  while (d <= end) {
    const sun = new Date(d);
    sun.setUTCDate(sun.getUTCDate() + 1);
    const iso = (x: Date) => x.toISOString().slice(0, 10);
    out.push({ key: iso(d), sat: iso(d), sun: iso(sun) });
    d.setUTCDate(d.getUTCDate() + 7);
  }
  return out;
}

const WEEKENDS = weekends();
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
  if (!Object.values(choices).some((c) => c !== "no"))
    return json({ error: "Marca al menos un fin de semana con «Puedo» o «Tal vez»." }, 400);

  await env.DB.prepare(
    `INSERT INTO votes (name_key, name, choices, comment, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(name_key) DO UPDATE SET name = ?2, choices = ?3, comment = ?4, updated_at = ?5`,
  )
    .bind(nameKey(name), name, JSON.stringify(choices), comment, new Date().toISOString())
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
<title>Junta de la Generación</title>
<meta name="description" content="Vota qué fines de semana de diciembre y enero puedes para la junta de la generación.">
<meta property="og:title" content="🎓 Junta de la Generación — ¿Cuándo puedes?">
<meta property="og:description" content="Marca los fines de semana de diciembre y enero que te acomodan.">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🎓</text></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{
  --bg:#fbf6ef; --bg2:#f3e9dc; --card:#ffffff; --ink:#1f1b16; --muted:#6f655a; --line:#e8ddcf;
  --accent:#e0532f; --accent-ink:#fff; --yes:#2f9e6b; --yes-bg:#e3f4ec; --maybe:#d99a1e; --maybe-bg:#fbf0d6;
  --no:#a99d90; --no-bg:#f1ebe4; --shadow:0 1px 2px rgba(60,40,20,.06),0 8px 24px rgba(60,40,20,.08);
}
@media (prefers-color-scheme: dark){
  :root{ --bg:#16130f; --bg2:#1f1a15; --card:#221d18; --ink:#f4ece2; --muted:#b0a395; --line:#3a3129;
    --accent:#ff7a52; --accent-ink:#1a0f0a; --yes:#4cc58e; --yes-bg:#173628; --maybe:#f0b445; --maybe-bg:#3a2d12;
    --no:#8a7e72; --no-bg:#2c251f; --shadow:0 1px 2px rgba(0,0,0,.3),0 8px 24px rgba(0,0,0,.35); }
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
.seg button[aria-pressed=true][data-v=maybe]{background:var(--maybe);color:#1f1606}
.seg button[aria-pressed=true][data-v=no]{background:var(--no-bg);color:var(--ink)}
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
  .seg button{flex:1;padding:9px 6px}
  .card{padding:18px;border-radius:18px}
}
</style>
</head>
<body>
<main class="wrap">
  <header>
    <span class="badge">🎓 Reencuentro de la generación</span>
    <h1>¿Cuándo nos <em>juntamos</em>?</h1>
    <p class="lead">Marca los fines de semana de diciembre y enero que te acomodan. Elegimos la fecha donde puedan más.</p>
  </header>

  <section class="card" id="form-card">
    <h2>Tu disponibilidad</h2>
    <p class="sub">Si ya votaste, escribe el mismo nombre y tu respuesta se actualiza.</p>
    <label class="f" for="name">Tu nombre</label>
    <input type="text" id="name" maxlength="60" autocomplete="name" placeholder="Ej: Camila Rojas">
    <div class="quick">
      <button class="chip" type="button" data-all="yes">✓ Puedo todos</button>
      <button class="chip" type="button" data-all="maybe">~ Tal vez todos</button>
      <button class="chip" type="button" data-all="no">Limpiar</button>
    </div>
    <div id="weekends"></div>
    <label class="f" for="comment" style="margin-top:18px">Comentario (opcional)</label>
    <textarea id="comment" maxlength="280" placeholder="Ej: prefiero sábado en la noche, llego de viaje el 20…"></textarea>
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
  <footer>Hecho con cariño para la generación 💛</footer>
</main>

<script>
const MONTHS=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const $=s=>document.querySelector(s);
let WEEKENDS=[], voters=[], choices={};
const parse=iso=>{const [y,m,d]=iso.split("-").map(Number);return {y,m:m-1,d}};
function label(w){const a=parse(w.sat),b=parse(w.sun);
  return a.m===b.m?"Sáb "+a.d+" y dom "+b.d+" de "+MONTHS[a.m]:"Sáb "+a.d+" de "+MONTHS[a.m]+" y dom "+b.d+" de "+MONTHS[b.m]}
function short(w){const a=parse(w.sat),b=parse(w.sun);return a.d+"–"+b.d+" "+MONTHS[a.m].slice(0,3)+(a.m!==b.m?"/"+MONTHS[b.m].slice(0,3):"")}
function el(tag,attrs,...kids){const e=document.createElement(tag);for(const k in attrs||{}){if(k==="class")e.className=attrs[k];else e.setAttribute(k,attrs[k])}
  for(const c of kids){if(c!=null)e.append(c)}return e}

function renderForm(){
  const box=$("#weekends");box.innerHTML="";let month=-1;
  for(const w of WEEKENDS){const m=parse(w.sat);
    if(m.m!==month){month=m.m;box.append(el("div",{class:"month"},MONTHS[m.m]+" "+m.y))}
    const seg=el("div",{class:"seg",role:"group","aria-label":label(w)});
    for(const [v,t] of [["yes","✓ Puedo"],["maybe","Tal vez"],["no","No puedo"]]){
      const b=el("button",{type:"button","data-v":v,"aria-pressed":String((choices[w.key]||"no")===v)},t);
      b.onclick=()=>{choices[w.key]=v;renderForm()};seg.append(b)}
    box.append(el("div",{class:"we"},el("div",{class:"d"},label(w)),seg))}
}

function renderResults(){
  const n=voters.length;
  $("#count").textContent=n===0?"Aún nadie vota. ¡Sé la primera persona!":n===1?"1 persona ha votado.":n+" personas han votado.";
  const res=$("#res");res.innerHTML="";if(!n){return}
  const stats=WEEKENDS.map(w=>{const y=[],m=[];for(const v of voters){const c=v.choices[w.key];if(c==="yes")y.push(v.name);else if(c==="maybe")m.push(v.name)}
    return {w,y,m,score:y.length+m.length*0.5}});
  const best=[...stats].sort((a,b)=>b.score-a.score||b.y.length-a.y.length)[0];
  if(best.score>0){res.append(el("div",{class:"best"},el("div",{class:"ic"},"🏆"),
    el("div",null,el("span",null,"Fecha favorita por ahora"),el("b",null,label(best.w)),
      el("span",null,best.y.length+" pueden"+(best.m.length?" · "+best.m.length+" tal vez":"")))))}
  res.append(el("div",{class:"legend"},el("span",null,el("i",{style:"background:var(--yes)"}),"Puedo"),el("span",null,el("i",{style:"background:var(--maybe)"}),"Tal vez")));
  for(const s of stats){
    const bar=el("div",{class:"bar"},el("i",{class:"y",style:"width:"+(s.y.length/n*100)+"%"}),el("i",{class:"m",style:"width:"+(s.m.length/n*100)+"%"}));
    const who=el("div",{class:"who"});
    if(s.y.length)who.append(el("span",{class:"y"},"✓ "),s.y.join(", "));
    if(s.m.length){if(s.y.length)who.append("  ·  ");who.append(el("span",{class:"m"},"~ "),s.m.join(", "))}
    if(!s.y.length&&!s.m.length)who.append("Nadie todavía");
    res.append(el("div",{class:"row"},el("div",{class:"top"},el("span",null,label(s.w)),
      el("span",{class:"n"},s.y.length+" ✓"+(s.m.length?" · "+s.m.length+" ~":""))),bar,who))}
  res.append(el("div",{class:"month"},"Quiénes votaron"));
  const ppl=el("div",{class:"people"});for(const v of voters)ppl.append(el("span",{class:"person"},v.name));res.append(ppl);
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
    $("#msg").className="msg ok";$("#msg").textContent="Ya votaste. Puedes cambiar tu respuesta cuando quieras."}
}

async function load(){
  try{const r=await fetch("/api/results");const d=await r.json();WEEKENDS=d.weekends;voters=d.voters}
  catch{$("#count").textContent="No se pudieron cargar los resultados."}
  try{loadMine()}catch{}
  renderForm();renderResults();
}

document.querySelectorAll("[data-all]").forEach(b=>b.onclick=()=>{for(const w of WEEKENDS)choices[w.key]=b.dataset.all;renderForm()});

$("#send").onclick=async()=>{
  const msg=$("#msg"),btn=$("#send");const name=$("#name").value.trim();
  if(name.length<2){msg.className="msg err";msg.textContent="Escribe tu nombre primero.";$("#name").focus();return}
  const payload={name,comment:$("#comment").value,choices:Object.fromEntries(WEEKENDS.map(w=>[w.key,choices[w.key]||"no"]))};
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
$("#wa").href="https://wa.me/?text="+encodeURIComponent("🎓 ¡Junta de la generación! Vota qué fin de semana de diciembre o enero puedes: "+url);
$("#copy").onclick=async()=>{try{await navigator.clipboard.writeText(url);$("#copy").textContent="✓ Link copiado"}catch{prompt("Copia el link:",url)}};
load();
</script>
</body>
</html>`;
