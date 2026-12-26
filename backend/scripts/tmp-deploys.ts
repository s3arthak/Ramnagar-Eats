const key = process.env.RENDER_KEY!;
const svc = "srv-da0tlbe1egvs739hmnk0";
const res = await fetch(`https://api.render.com/v1/services/${svc}/deploys?limit=3`, { headers: { Authorization: `Bearer ${key}` } });
const data = await res.json();
console.log(JSON.stringify(data).slice(0, 800));
