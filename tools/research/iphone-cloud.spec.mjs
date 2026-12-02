// Copy this spec into a Playwright Test project configured for real iOS Safari.
import { test, expect } from '@playwright/test';

test('capture iPhone lab observations without model guessing', async ({ page }, testInfo) => {
  const url = new URL(process.env.DEVICOR_LAB_URL);
  expect(url.protocol, 'Use an HTTPS test origin so Safari can expose WebGPU').toBe('https:');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto(url.href);
  expect(response?.ok()).toBe(true);
  const status = page.getByRole('status');
  const report = page.getByRole('textbox');
  for (let run = 1; run <= 3; run++) {
    // Load a new page between samples; these are repeats on one unit, not independent devices.
    if (run > 1) await page.reload();
    await page.getByRole('button', { name: 'Measure capabilities' }).click();
    await expect(status).toContainText('Measurement complete', { timeout: 8_000 });
    const capabilityBounds = JSON.parse(await report.inputValue());
    expect(capabilityBounds.capabilities.secureContext).toBe(true);
    expect(capabilityBounds.capabilities.safariVersion).toMatch(/^\d+\.\d+/);
    expect(capabilityBounds.capabilities.idle.visibleThroughout).toBe(true);
    expect(capabilityBounds.capabilities.codecs.rows).toHaveLength(18);

    await page.getByRole('button', { name: 'Measure automatic scroll' }).click();
    await expect(status).toContainText('Measurement complete', { timeout: 4_000 });
    const capture = JSON.parse(await report.inputValue());
    expect(capture.automaticScroll.error).toBeUndefined();
    if (!capture.automaticScroll.skipped) expect(capture.automaticScroll.visibleThroughout).toBe(true);
    await testInfo.attach(`iphone-lab-run-${run}`, {
      body: JSON.stringify({ project: testInfo.project.name, capture }, null, 2),
      contentType: 'application/json',
    });
  }
  expect(errors).toEqual([]);
});
