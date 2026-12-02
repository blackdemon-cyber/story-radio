const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
  try{
    const page=await browser.newPage();
    page.on('pageerror',e=>console.error(e.message));
    const external=[];
    await page.route('**/*',route=>{
      const u=new URL(route.request().url());
      if((u.protocol==='http:'||u.protocol==='https:') && u.hostname!=='127.0.0.1'){external.push(u.hostname);return route.abort();}
      return route.continue();
    });
    await page.goto('http://127.0.0.1:8000');
    await page.locator('#chapters option').first().waitFor({state:'attached'});
    await page.locator('#add').click();
    await page.locator('#character').fill('Maya');
    await page.locator('#add-character').click();
    await page.getByLabel('Voice for Maya').selectOption('bf_emma');
    await page.locator('#text').fill('The door opened.\nMaya: Come in, she said.\nThere was a book waiting on the table.');
    const assigned=await page.evaluate(()=>castUnits(chapter.text,$('voice').value,book.cast).map(group=>[group[0],group[2]]));
    assert.deepEqual(assigned.map(g=>g[1]),['af_heart','bf_emma','af_heart']);
    assert.ok(!assigned[1][0].includes('Maya:'));
    await page.getByText('Saved on this device',{exact:true}).waitFor();
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('#text').value.includes('Come in'));
    await page.locator('#play').click();
    await page.waitForFunction(()=>document.querySelector('#audio').currentSrc.startsWith('blob:') || document.querySelector('#status').textContent.startsWith('Narration unavailable'),{},{timeout:180000});
    assert.ok(!(await page.locator('#status').textContent()).startsWith('Narration unavailable'),await page.locator('#status').textContent());
    await page.waitForFunction(()=>document.querySelector('#audio').currentTime>1);
    await page.locator('#bookmark').click();
    const saved=await page.locator('#audio').evaluate(a=>a.currentTime);
    await page.reload();
    await page.locator('#play').filter({hasText:'Resume from'}).waitFor();
    assert.equal(await page.locator('#chapters').evaluate(e=>e.selectedIndex),1);
    assert.equal(await page.getByLabel('Voice for Maya').inputValue(),'bf_emma');
    await page.locator('#play').click();
    await page.waitForFunction(t=>{const a=document.querySelector('#audio');return !a.paused && a.currentTime>=t-.15;},saved);
    assert.deepEqual(external,[]);
    await page.getByText('Chapter finished',{exact:true}).waitFor({timeout:45000});
    assert.ok(await page.locator('#audio').evaluate(a=>a.duration>1 && a.ended));
    console.log('Passed bookshelf persistence and continuous two-paragraph neural audio playback.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
