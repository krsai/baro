import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const source = path => fileURLToPath(new URL('../frontend/src/' + path, import.meta.url));
const browser = await chromium.launch(process.env.CHROME_PATH
  ? {executablePath: process.env.CHROME_PATH} : {channel: 'chrome'});
try {
  const page = await browser.newPage();
  await page.setContent(`
    <div id="root"><button>Save</button></div>
    <div role="dialog">
      <h2 class="MuiTypography-root">Quantity review</h2>
      <table><thead><tr><th>Process</th></tr></thead>
      <tbody><tr onclick="this.dataset.open='yes'">
        <td>C04 · Thùa khuyết cạp</td><td>200</td>
      </tr></tbody></table>
    </div>`);
  await page.addStyleTag({path: source('styles/base.css')});
  await page.addScriptTag({path: source('utils/textSelection.mjs')});
  for (const selector of ['button', 'h2', 'th']) {
    assert.equal(await page.locator(selector).evaluate(el => getComputedStyle(el).userSelect), 'none');
  }
  const cell = page.locator('td').first();
  const row = page.locator('tbody tr');
  const {x, y, width, height} = await cell.boundingBox();
  await page.mouse.move(x + 1, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width - 1, y + height / 2, {steps: 12});
  await page.mouse.up();
  assert.equal(await page.evaluate(() => getSelection().toString()), await cell.textContent());
  assert.equal(await row.getAttribute('data-open'), null);
  assert.ok(await cell.evaluate(el => el.dispatchEvent(
    new MouseEvent('contextmenu', {bubbles: true, cancelable: true}))));
  await cell.click();
  assert.equal(await row.getAttribute('data-open'), 'yes');
} finally {
  await browser.close();
}
