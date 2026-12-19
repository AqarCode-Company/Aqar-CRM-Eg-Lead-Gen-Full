import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:true, args:['--no-sandbox','--disable-dev-shm-usage']});
const p = await b.newPage();
await p.setViewport({width:1440,height:900});
await p.goto('http://127.0.0.1:3000/', {waitUntil:'networkidle2'});
await p.waitForSelector('input[type=email]', {timeout:25000});
await p.type('input[type=email]','rig@aqarcode.test');
await p.type('input[type=password]','RigPass1234');
await p.click('form button[type=submit]');
await p.waitForSelector('main#crm-main', {timeout:25000});
let bad = 0;
for (const locale of ['ar','en']) {
  await p.evaluate((l)=>localStorage.setItem('aqarcode_crm_locale',l), locale);
  for (const r of ['/','/companies','/contacts','/opportunities','/follow-ups','/imports','/reports','/settings','/prospects']) {
    await p.goto('http://127.0.0.1:3000'+r, {waitUntil:'networkidle2'});
    await new Promise(x=>setTimeout(x,700));
    for (const w of [320,375,768,1024,1280,1440]) {
      await p.setViewport({width:w,height:900});
      await new Promise(x=>setTimeout(x,180));
      const o = await p.evaluate(() => { const d=document.documentElement; const leftmost=[...document.querySelectorAll('body *')].reduce((m,el)=>{const r=el.getBoundingClientRect(); return r.width>0?Math.min(m,r.left):m;},0); return Math.max(Math.max(0,d.scrollWidth-d.clientWidth), Math.max(0,-leftmost)); });
      if (o > 1) { bad++; console.log(`${locale} ${r} ${w}: ${Math.round(o)}`); }
    }
  }
}
console.log('screens with overflow:', bad);
await b.close();
