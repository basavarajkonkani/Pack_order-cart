// Unit tests for the customer-side delivery + printing display logic.
//
// The helpers under test are pure (no React Native / Firebase imports), so
// this runs directly under plain Node:
//
//   node --test tests/unit/delivery-display.test.mjs
//
// These cover the admin-configured options, the Custom branch, and the
// legacy fallback behaviour for products that predate the delivery/printing
// fields (they must keep displaying the old hardcoded values).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getDeliveryDisplayText, getPrintingDisplayText } from '../../lib/deliveryDisplay.mjs';

const baseProduct = { name: 'Silver Standy Pouch', desc: 'desc' };

// --- getDeliveryDisplayText -------------------------------------------------

test('legacy product (no delivery field) falls back to "Ships within 24 hours"', () => {
  assert.equal(getDeliveryDisplayText({ ...baseProduct }), 'Ships within 24 hours');
});

test('disabled delivery is hidden (null)', () => {
  assert.equal(
    getDeliveryDisplayText({ ...baseProduct, delivery: { enabled: false, option: 'within_24_hours' } }),
    null,
  );
});

for (const [option, expected] of [
  ['within_60_minutes', 'Ships within 60 minutes'],
  ['within_24_hours', 'Ships within 24 hours'],
  ['within_7_days', 'Ships within 7 days'],
  ['within_15_days', 'Ships within 15 days'],
  ['within_20_days', 'Ships within 20 days'],
]) {
  test(`predefined option ${option} renders "${expected}"`, () => {
    assert.equal(
      getDeliveryDisplayText({ ...baseProduct, delivery: { enabled: true, option } }),
      expected,
    );
  });
}

test('custom option uses the admin description when provided', () => {
  assert.equal(
    getDeliveryDisplayText({
      ...baseProduct,
      delivery: { enabled: true, option: 'custom', description: 'Ships in 3 business days' },
    }),
    'Ships in 3 business days',
  );
});

test('custom option derives a message from the duration when no description is given', () => {
  assert.equal(
    getDeliveryDisplayText({
      ...baseProduct,
      delivery: { enabled: true, option: 'custom', customDuration: { value: 2, unit: 'days' } },
    }),
    'Ships within 2 days',
  );
});

test('custom option with neither description nor duration is hidden (null)', () => {
  assert.equal(
    getDeliveryDisplayText({ ...baseProduct, delivery: { enabled: true, option: 'custom' } }),
    null,
  );
});

test('whitespace-only custom description is treated as empty', () => {
  assert.equal(
    getDeliveryDisplayText({
      ...baseProduct,
      delivery: { enabled: true, option: 'custom', description: '   ', customDuration: { value: 5, unit: 'hours' } },
    }),
    'Ships within 5 hours',
  );
});

// --- getPrintingDisplayText -------------------------------------------------

test('printing plain_pouches renders the plain label', () => {
  assert.equal(
    getPrintingDisplayText({ ...baseProduct, printing: { type: 'plain_pouches' } }),
    'Plain pouches without custom printing',
  );
});

test('printing custom_printed renders the printed label', () => {
  assert.equal(
    getPrintingDisplayText({ ...baseProduct, printing: { type: 'custom_printed' } }),
    'Custom-printed stand-up pouches',
  );
});

test('printing other uses the custom text', () => {
  assert.equal(
    getPrintingDisplayText({ ...baseProduct, printing: { type: 'other', customText: 'Frosted zip bags' } }),
    'Frosted zip bags',
  );
});

test('printing other with empty custom text returns empty string', () => {
  assert.equal(
    getPrintingDisplayText({ ...baseProduct, printing: { type: 'other', customText: '   ' } }),
    '',
  );
});

test('legacy printing inferred from a "printed" product name', () => {
  assert.equal(
    getPrintingDisplayText({ name: 'Custom Printed Pouch', desc: 'desc' }),
    'Custom-printed stand-up pouches',
  );
});

test('legacy printing inferred from a non-printed product name', () => {
  assert.equal(getPrintingDisplayText({ ...baseProduct }), 'Plain pouches without custom printing');
});
