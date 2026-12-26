const key = process.env.RENDER_KEY!;
const svc = "srv-da0tlbe1egvs739hmnk0";
const res = await fetch(`https://api.render.com/v1/services/${svc}/deploys?limit=2`, { headers: { Authorization: `Bearer ${key}` } });
const data = await res.json();
for (const d of (data as any)) console.log(d.deploy.id, d.deploy.status, d.deploy.commit.id.slice(0,7));
