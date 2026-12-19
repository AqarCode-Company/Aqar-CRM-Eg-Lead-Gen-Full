import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:true, args:['--no-sandbox','--disable-dev-shm-usage']});
const p = await b.newPage();
p.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0,300)));
await p.setViewport({width:1440,height:900});
await p.goto('http://127.0.0.1:3000/', {waitUntil:'networkidle2'});
await p.waitForSelector('input[type=email]', {timeout:15000});
await p.type('input[type=email]','rig@aqarcode.test');
await p.type('input[type=password]','RigPass1234');
await p.click('form button[type=submit]');
await p.waitForSelector('main', {timeout:25000});
await new Promise(r=>setTimeout(r,3000));
const info = await p.evaluate(()=>({
  url: location.href, dir: document.documentElement.dir, lang: document.documentElement.lang,
  mainId: document.querySelector('main')?.id,
  h1: [...document.querySelectorAll('h1')].map(h=>h.textContent.trim()),
  ls: Object.keys(localStorage),
  nav: [...document.querySelectorAll('aside button, aside a')].map(e=>e.textContent.trim()).filter(Boolean).slice(0,45),
  quickAdd: [...document.querySelectorAll('button')].map(e=>e.textContent.trim()).filter(t=>t.includes('إضافة')||t.includes('Add')).slice(0,6),
  tables: document.querySelectorAll('table').length,
}));
console.log(JSON.stringify(info,null,1));
const ax = await p.accessibility.snapshot({interestingOnly:true});
console.log('AX root children', ax?.children?.length);
await b.close();
