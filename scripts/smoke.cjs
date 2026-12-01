const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
  try{
    const page=await browser.newPage();
    page.on('pageerror',e=>console.error(e.message));
    await page.goto('http://127.0.0.1:8000');
    await page.locator('#chapters option').first().waitFor({state:'attached'});
    await page.locator('#text').fill('The door opened.\n\nCome in, she said.');
    await page.getByText('Saved on this device',{exact:true}).waitFor();
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('#text').value.includes('Come in'));
    await page.locator('#play').click();
    await page.waitForFunction(()=>document.querySelector('#audio').currentSrc.startsWith('blob:') || document.querySelector('#status').textContent.startsWith('Narration unavailable'),{},{timeout:180000});
    assert.ok(!(await page.locator('#status').textContent()).startsWith('Narration unavailable'),await page.locator('#status').textContent());
    await page.getByText('Chapter finished',{exact:true}).waitFor({timeout:45000});
    assert.ok(await page.locator('#audio').evaluate(a=>a.duration>1 && a.ended));
    console.log('Passed bookshelf persistence and continuous two-paragraph neural audio playback.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
