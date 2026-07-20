const { chromium } = require('@playwright/test');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });

  const svgPath = path.resolve('stu_bus_tracker_icon.svg').replace(/\\/g, '/');
  const targetPath = path.resolve('apps/driver-mobile/app/src/main/res/drawable-nodpi/stu_bus_tracker_icon.png');

  await page.goto(`file:///${svgPath}`, { waitUntil: 'load' });
  const svg = page.locator('svg');
  await svg.screenshot({ path: targetPath, omitBackground: true });

  await browser.close();
  console.log(targetPath);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
