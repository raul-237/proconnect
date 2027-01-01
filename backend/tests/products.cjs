// Run only against a disposable migrated database.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const db = require('../src/config/database');
assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/pc_test_\d+$/);
const server = require('node:http').createServer(require('../src/app'));
const file = require('node:path').resolve(__dirname, '../../admin/src/assets/proconnect-plus.jpeg');
(async () => {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const baseURL = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({channel:'chrome'});
  const page = await browser.newPage({ baseURL });
  page.setDefaultTimeout(10000);
  const pageErrors = [];
  page.on('pageerror',error => pageErrors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  const client = await browser.newContext({ baseURL });
  const auth = async (context, name) => {
    const result = await context.request.post('/api/auth/register',{ data:{ name, email:name+'@example.org', password:'Temporary 123456' } });
    assert.equal(result.status(),200);
  };
  const list = async () => (await (await client.request.get('/api/products')).json()).products;
  const click = text => page.getByRole('button',{name:text,exact:true}).click();
  const fill = (name,value) => page.fill('[name="'+name+'"]',value);
  try {
    await auth(client,'client');
    await auth(page,'admin');
    await db.user.update({ where:{email:'admin@example.org'},data:{role:'ADMIN'} });
    await page.context().clearCookies();
    await page.goto('/');
    await page.click('#cordHit');
    await page.fill('#userField','admin@example.org');
    await page.fill('#passField','Temporary 123456');
    await page.click('#submitBtn');
    await page.waitForURL('**/dashboard');
    await page.locator('.sidebar a[href="/products"]').click();
    await page.click('#add');
    for (const [key,value] of Object.entries({brand:'Samsung',name:'S24',price:'320000',location:'Douala',storage:'256 Go',quantity:'3',warranty_months:'6'})) await fill(key,value);
    await page.check('[name=negotiable]');
    await page.setInputFiles('#files',[file,file]);
    const video = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      const recorder = new MediaRecorder(canvas.captureStream(10),{ mimeType:'video/webm' });
      const result = new Promise(resolve => recorder.ondataavailable = async event => resolve([...new Uint8Array(await event.data.arrayBuffer())]));
      recorder.start();
      canvas.getContext('2d').fillRect(0,0,60,60);
      await new Promise(done=>setTimeout(done,300));
      recorder.stop();
      return result;
    });
    await page.setInputFiles('#files',{name:'test.webm',mimeType:'video/webm',buffer:Buffer.from(video)});
    await click('Enregistrer');
    await click('Détails');
    const [item] = await list();
    assert.equal(item.product_images.length,3);
    assert.equal(item.specifications.storage,'256 Go');
    assert.equal(item.negotiable,true);
    const url = item.product_images[2].url;
    assert.equal((await client.request.get(url,{headers:{Range:'bytes=0-10'}})).status(),206);
    const endpoint = '/api/products/'+item.id;
    const headers = {'X-Proconnect':'products','If-Match':'1'};
    for (const method of ['POST','PUT','DELETE','PATCH']) {
      assert.equal((await client.request.fetch(method==='POST'?'/api/products':endpoint,{method,headers})).status(),403);
    }
    await click('Fermer');
    await click('Modifier');
    await fill('quantity','5');
    await fill('price','300000');
    await page.locator('#preview button').first().click();
    await click('Enregistrer');
    await page.waitForSelector('text=Modifications enregistrées.');
    assert.equal((await list())[0].product_images.length,2);
    assert.equal((await list())[0].stocks[0].quantity,5);
    assert.equal((await db.stockMovement.count()),2);
    assert.equal((await page.request.patch(endpoint,{headers})).status(),409);
    await require('./stock.cjs')(page,client,item,list);
    await require('./orders.cjs')(page,client,item,list);
    await require('./sales.cjs')(page,client,list);
    await require('./barter.cjs')(page,client,list);
    await require('./finance.cjs')(page,client);
    await page.fill('#search','S24');
    await click('Désactiver');
    await page.waitForSelector('text=Annonce désactivée.');
    assert.equal((await list()).length,0);
    assert.equal((await client.request.get(url)).status(),404);
    await click('Activer');
    await page.waitForSelector('text=Annonce publiée.');
    await page.setViewportSize({width:375,height:820});
    assert(await page.evaluate(()=> document.documentElement.scrollWidth <= innerWidth));
    await click('Supprimer');
    await page.waitForSelector('text=Annonce supprimée.');
    assert.equal((await list()).length,0);
    assert.deepEqual(pageErrors,[]);
    console.log('Products OK');
  } catch(e) {
    console.error(await page.locator('body').innerText());
    throw e;
  } finally {
    await browser.close();
    await require('../src/services/product-media').remove(await db.productImage.findMany());
    await db.$disconnect();
    server.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
