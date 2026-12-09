'use strict';

// The trigger's polling cursor and the price formatting, against the built package with a stubbed API.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SupersliceTrigger } = require('../dist/nodes/Superslice/SupersliceTrigger.node.js');
const { present } = require('../dist/nodes/Superslice/shared.js');

function context(pages, mode = 'trigger') {
	const state = {};
	let call = 0;
	return {
		state,
		getWorkflowStaticData: () => state,
		getMode: () => mode,
		getNode: () => ({ name: 'Superslice Trigger' }),
		getCredentials: async () => ({ apiUrl: 'https://api.superslice.co' }),
		helpers: { httpRequestWithAuthentication: async () => ({ statusCode: 200, body: { data: pages[Math.min(call++, pages.length - 1)] } }) },
	};
}

const slice = (id, status, finished_at = null) => ({ id, status, finished_at, price: null, result: null });

test('the first poll sets the cursor, later polls return each slice once when it finishes, in any order', async () => {
	const poll = new SupersliceTrigger().poll;
	const later = new Date(Date.now() + 60_000).toISOString();
	const evenLater = new Date(Date.now() + 120_000).toISOString();
	const ctx = context([
		[slice('job_2', 'succeeded', '2020-01-01T00:00:00.000Z')],
		[slice('job_3', 'queued'), slice('job_2', 'succeeded', '2020-01-01T00:00:00.000Z'), slice('job_1', 'failed', later)],
		[slice('job_3', 'succeeded', evenLater), slice('job_2', 'succeeded', '2020-01-01T00:00:00.000Z'), slice('job_1', 'failed', later)],
		[slice('job_3', 'succeeded', evenLater), slice('job_1', 'failed', later)],
	]);
	assert.equal(await poll.call(ctx), null, 'nothing on the first poll');
	assert.deepEqual((await poll.call(ctx))[0].map((i) => i.json.id), ['job_1'], 'an older slice that finished later still fires');
	assert.deepEqual((await poll.call(ctx))[0].map((i) => i.json.id), ['job_3']);
	assert.equal(await poll.call(ctx), null, 'nothing twice');
});

test('a manual test returns the latest finished slice', async () => {
	const ctx = context([[slice('job_3', 'queued'), slice('job_2', 'succeeded', '2020-01-01T00:00:00.000Z')]], 'manual');
	assert.deepEqual((await new SupersliceTrigger().poll.call(ctx))[0].map((i) => i.json.id), ['job_2']);
});

test('the price total uses the currency\'s decimals and the print time reads as hours and minutes', () => {
	const usd = present({ price: { currency: 'USD', total_minor: 850 }, result: { print_time_s: 3599 } });
	assert.equal(usd.price_total, '8.50');
	assert.equal(usd.print_time, '1 h 0 min');
	assert.equal(present({ price: { currency: 'JPY', total_minor: 1200 }, result: null }).price_total, '1200');
	assert.equal(present({ price: null, result: { print_time_s: 0 } }).price_total, null);
});
