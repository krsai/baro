// Run the shared order fixture in multi-order dispatch mode.
process.argv.push('--batch-only');
await import('./order-shipments-browser.test.mjs');
