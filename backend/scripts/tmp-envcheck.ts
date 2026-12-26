const key = process.env.RENDER_KEY!;
const svc = "srv-da0tlbe1egvs739hmnk0";
const res = await fetch(`https://api.render.com/v1/services/${svc}/env-vars`, { headers: { Authorization: `Bearer ${key}` } });
const data = await res.json();
for (const x of data as any[]) {
  const k = x.envVar.key;
  if (k.includes("URL") || k.includes("GOOGLE") || k.includes("REDIRECT")) console.log(k, "=", x.envVar.value);
}
