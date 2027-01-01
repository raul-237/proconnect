const assert = require('node:assert/strict');

module.exports = async function testStock(page, client, item, list) {
  assert.equal((await client.request.get('/api/stock')).status(),403);
  assert.equal((await client.request.post('/api/stock/movements')).status(),403);
  await page.locator('.sidebar a[href="/stock"]').click();
  await page.waitForSelector('#rows tr');
  const move = async (kind, amount, location) => {
    await page.getByRole('button',{ name:kind,exact:true }).first().click();
    if (location) {
      await page.selectOption('#source','');
      await page.fill('#location',location);
    }
    await page.fill('#amount',String(amount));
    await page.fill('#reason','Inventaire test');
    await page.click('#save');
    await page.waitForSelector('#modal',{state:'hidden'});
    await page.waitForSelector('text=Mouvement enregistré.');
  };
  await move('Entrée',15);
  assert.equal(await page.innerText('#high'),'1');
  await move('Sortie',20);
  assert.equal(await page.innerText('#empty'),'1');
  const post = data => page.request.post('/api/stock/movements',{
    headers:{'X-Proconnect':'stock'},data:{product_id:item.id,stock_id:item.stocks[0].id,reason:'Contrôle',expected:0,...data}
  });
  assert.equal((await post({kind:'OUT',amount:1})).status(),409);
  await move('Ajustement',7);
  await move('Entrée',23,'Yaoundé');
  assert.equal(await page.innerText('#sum'),'30');
  await page.selectOption('#site','Yaoundé');
  assert.equal(await page.innerText('#sum'),'23');
  await page.setViewportSize({width:375,height:820});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  await page.click('#log');
  await page.waitForSelector('#rows tr');
  assert.match(await page.innerText('#rows'),/Yaoundé/);
  assert.equal(await page.locator('#rows tr').count(),1);
  await page.selectOption('#site','');
  await page.waitForSelector('#rows tr:nth-child(6)');
  assert.equal((await list())[0].stocks.length,2);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({width:1280,height:800});
  const concurrent = await Promise.all([1,2].map(() => post({kind:'OUT',amount:5,expected:7})));
  assert.deepEqual(concurrent.map(r=>r.status()).sort(),[201,409]);
  assert.equal((await list())[0].stocks.find(s=>s.location==='Douala').quantity,2);
  await page.goto('/products');
  await page.getByRole('button',{name:'Modifier'}).click();
  await page.fill('[name=price]','299000');
  await page.click('#save');
  await page.waitForSelector('text=Modifications enregistrées.');
  assert.equal((await list())[0].stocks.reduce((total,s)=>total+s.quantity,0),25);
  console.log('Stock OK');
};
