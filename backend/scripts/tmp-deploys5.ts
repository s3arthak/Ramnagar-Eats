const key = process.env.RENDER_KEY!;
const svc = "srv-da0tlbe1egvs739hmnk0";
const res = await fetch(`https://api.render.com/v1/services/${svc}/deploys?limit=1`, { headers: { Authorization: `Bearer ${key}` } });
const data = await res.json();
console.log((data as any)[0].deploy.status, (data as any)[0].deploy.commit.id.slice(0,7));
