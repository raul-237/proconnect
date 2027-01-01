const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const db = require('../src/config/database');
assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/pc_test_\d+$/);
const server = require('node:http').createServer(require('../src/app'));

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ channel: 'chrome' });
  const email = 'redirect@example.org';
  try {
    for (const scenario of ['register', 'customer', 'admin']) {
      if (scenario === 'admin') await db.user.update({where:{email},data:{role:'ADMIN'}});
      const p = await browser.newPage();
      p.setDefaultTimeout(9000);
      const destination = scenario === 'admin' ? '/dashboard' : '/products';
      await p.goto(url);
      await p.evaluate(()=>document.addEventListener('animationend',event=>{
        if(event.animationName==='draw-check')sessionStorage.setItem('success','complete');
      }));
      await p.locator('#cordHit').dispatchEvent('click');
      if (scenario === 'register') {
        await p.click('#tabRegister');
        await p.fill('#fullName','Client test');
        await p.fill('#confirmPass','Testconnexion123');
      }
      await p.fill('#userField',email);
      await p.fill('#passField','Testconnexion123');
      await p.click('#submitBtn');
      await p.locator('#successOverlay').waitFor();
      await p.waitForURL(url+destination);
      assert.equal(await p.evaluate(()=>sessionStorage.getItem('success')), 'complete');
      await p.goto(url);
      await p.waitForURL(url+destination);
      await p.close();
      console.log(scenario, destination, 'OK');
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{
  server.close();
  await db.$disconnect();
});
