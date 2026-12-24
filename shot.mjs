import { chromium } from '@playwright/test';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
await page.goto('http://127.0.0.1:3210/login', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
const btn = page.locator('[data-a11y-auth="submit"]');
await btn.waitFor({ timeout: 30000 });
await btn.screenshot({ path: '/tmp/btn-ar.png' });
// The longest case: a longer Arabic label, still inside the same pill.
await btn.evaluate((el) => { el.textContent = 'الدخول عبر حساب Google إلى مساحة العمل الخاصة بالشركة'; });
await page.waitForTimeout(300);
await btn.screenshot({ path: '/tmp/btn-ar-long.png' });
// Latin text in the same control.
await btn.evaluate((el) => { el.textContent = 'Continue with Google'; });
await page.waitForTimeout(300);
await btn.screenshot({ path: '/tmp/btn-en.png' });
const box = await btn.boundingBox();
const scroll = await btn.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
console.log(JSON.stringify({ box, scroll }));
await browser.close();
