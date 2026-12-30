// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_UPLOAD_BYTES, designNotes, newHistory, normalizePhone, orderQuantity, parseQuantity, pushHistory, redoHistory, sizeSummary, undoHistory, uploadProblem, orderDetails, orderToSave, restoreOrder, viewLabels } from '../react-source/pages/Customize/utils/designRules.mjs';

test('undo and redo restore the design and return to the view that changed', () => {
  const start = newHistory(2);
  const front = pushHistory(start, { views: [['logo'], []], view: 0 });
  const back = pushHistory(front, { views: [['logo'], ['text']], view: 1 });
  const undone = undoHistory(back);
  assert.deepEqual(undone.history.present.views, [['logo'], []]);
  assert.equal(undone.view, 1);
  const redone = redoHistory(undone.history);
  assert.deepEqual(redone.history.present.views, [['logo'], ['text']]);
  assert.equal(redone.view, 1);
  assert.equal(undoHistory(start), null);
  assert.equal(redoHistory(back), null);
});
test('a new change clears redo, and history is capped', () => {
  const undone = undoHistory(pushHistory(newHistory(1), { views: [['a']] })).history;
  assert.equal(pushHistory(undone, { views: [['b']] }).future.length, 0);
  let history = newHistory(1);
  for (let i = 0; i < 100; i += 1) history = pushHistory(history, { views: [[i]] });
  assert.equal(history.past.length, 30);
});
test('a saved design is only restored when it fits the product', () => {
  const saved = { views: [['logo'], []], colors: { collar: '#fff' } };
  assert.deepEqual(newHistory(2, saved).present, { ...saved, view: 0 });
  assert.deepEqual(newHistory(3, saved).present.views, [[], [], []]);
  assert.deepEqual(newHistory(1, { views: ['x'] }).present.views, [[]]);
});
test('phone numbers pasted with a country code or spaces are accepted', () => {
  for (const value of ['9876543210', '+91 98765 43210', '919876543210', '09876543210', '0091-9876543210']) assert.equal(normalizePhone(value), '9876543210', value);
  assert.equal(normalizePhone('98765432101'), '98765432101', 'a wrong number is not silently shortened');
  assert.equal(normalizePhone('9198'), '9198');
  assert.equal(normalizePhone('abc'), '');
});
test('quantities are whole, never negative and bounded', () => {
  assert.deepEqual(['5', '-5', '2.9', '', 'x', '99999999'].map(parseQuantity), [5, 0, 2, 0, 0, 100000]);
});
test('garments total their sizes and other products use their own quantity', () => {
  assert.equal(orderQuantity({ sizes: { M: 12, XL: 3 }, quantity: 0 }), 15);
  assert.equal(orderQuantity({ sizes: { M: 0 }, quantity: 250 }), 250);
  assert.equal(orderQuantity({ sizes: { M: 0 }, quantity: 0 }), 0);
});
test('uploads must be non-empty images of 10 MB or less', () => {
  assert.equal(uploadProblem({ type: 'image/png', size: 10 }), null);
  assert.match(uploadProblem({ type: 'application/pdf', size: 10 }), /image file/);
  assert.match(uploadProblem({ type: 'image/png', size: 0 }), /empty/);
  assert.match(uploadProblem({ type: 'image/png', size: MAX_UPLOAD_BYTES + 1 }), /10 MB/);
});
test('the enquiry carries sizes, specifications and colours', () => {
  assert.equal(sizeSummary({ M: 5, L: 0, XL: 2 }), 'M: 5, XL: 2');
  assert.equal(designNotes({ message: ' Need soon ', material: 'Cotton', printType: 'Embroidery', colors: { fullTshirt: '#e21215' }, colorLabels: { fullTshirt: 'Body' } }),
    'Need soon\nMaterial: Cotton\nPrint type: Embroidery\nColours: Body #e21215');
  assert.equal(designNotes({}), '');
});
test('the preview and PDF list every choice the customer made', () => {
  const order = { companyname: 'Acme', sizes: { M: 5, L: 0 }, quantity: 0, material: 'Cotton', printType: 'Embroidery', message: ' हिन्दी ' };
  assert.deepEqual(orderDetails({ productName: 'Polo', order, colors: { collar: '#ffffff' }, colorLabels: { collar: 'Collar' } }), [
    ['Product', 'Polo'], ['Company', 'Acme'], ['Quantity', '5'], ['Sizes', 'M: 5'], ['Material', 'Cotton'], ['Print type', 'Embroidery'], ['Colours', 'Collar #ffffff'], ['Requirement', 'हिन्दी']]);
  assert.deepEqual(orderDetails({ productName: 'Bag', order: { quantity: 40 } }), [['Product', 'Bag'], ['Quantity', '40']]);
});
test('order choices survive a refresh without contact details', () => {
  const empty = { sizes: { M: 0, L: 0 }, quantity: 0, material: '', printType: '', companyname: '', phone: '', message: '' };
  const saved = JSON.parse(JSON.stringify(orderToSave({ ...empty, sizes: { M: 4, L: 0 }, quantity: 70, material: 'Cotton', phone: '9876543210', companyname: 'Acme' }, 50)));
  assert.doesNotMatch(JSON.stringify(saved), /9876543210|Acme/);
  assert.deepEqual(restoreOrder(empty, saved, 50), { ...empty, sizes: { M: 4, L: 0 }, quantity: 70, material: 'Cotton' });
  assert.equal(restoreOrder(empty, saved, 200).quantity, 200, 'a new choice on the product page wins');
  assert.deepEqual(restoreOrder(empty, { sizes: 'x', quantity: -1 }, 0), empty);
});

test('only garments have named sides; product photos come in any order', () => {
  assert.deepEqual(viewLabels(true, 4), ['Front View', 'Back View', 'Left View', 'Right View']);
  assert.deepEqual(viewLabels(false, 3), ['Photo 1', 'Photo 2', 'Photo 3']);
});
