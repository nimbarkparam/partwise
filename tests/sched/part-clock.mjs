#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Partwise contributors
// The shared part clock, with made-up attempts and a fixed input instant.
// No state folder, CLI run, timer or external service is used.
// Run: node tests/sched/part-clock.mjs
import { activeMinutes } from '../../dashboard/lib/vm/part-clock.js';

let pass = 0, fail = 0;
function check(name, attempts, expected, opts, now = '2026-01-15T12:00:00Z') {
  try {
    const actual = activeMinutes(attempts, now, opts);
    const ok = actual === expected;
    ok ? pass++ : fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` (expected ${expected}, got ${actual})`}`);
  } catch (error) {
    fail++;
    console.log(`FAIL  ${name} (${error.message})`);
  }
}
const time = (clock) => `2026-01-15T${clock}:00Z`;
const work = (start, end) => ({ kind: 'work', started: time(start), ...(end ? { ended: time(end) } : {}) });

check('one closed work attempt', [work('10:00', '10:30')], 30);
check('overlap counted once', [work('10:00', '10:30'), work('10:20', '10:50')], 50);
check('waiting between attempts excluded', [work('10:00', '10:20'), work('11:00', '11:10')], 30);
check('an older attempt without kind counts as work', [{ started: time('10:00'), ended: time('10:15') }], 15);
const critic = { kind: 'critic', started: time('10:00'), ended: time('10:40') };
check('critic excluded from the work clock', [critic], 0);
check('critic counted on its own clock', [critic], 40, { kind: 'critic' });
check('work excluded from the critic clock', [work('10:00', '10:30')], 0, { kind: 'critic' });
check('open running work reaches now', [work('11:30')], 30, { status: 'running' });
check('open work without a supplied status reaches now', [work('11:30')], 30);
for (const status of ['paused', 'needs_input', 'parked', 'queued', 'waiting']) {
  check(`open work stops while ${status}`, [work('11:30')], 0, { status });
}
check('closed work still counts while paused', [work('10:00', '10:30')], 30, { status: 'paused' });
check('open critic runs while reviewing', [{ kind: 'critic', started: time('11:30') }], 30, { kind: 'critic', status: 'reviewing' });
check('open critic stops while work is running', [{ kind: 'critic', started: time('11:30') }], 0, { kind: 'critic', status: 'running' });
check('an invalid start is skipped', [{ started: 'not a date', ended: time('11:00') }], 0);
check('invalid entries do not hide valid work', [null, {}, { started: 'not a date' }, work('10:00', '10:30')], 30);
check('reversed and zero-length attempts do not subtract time', [work('11:00', '10:00'), work('10:00', '10:00')], 0);
check('an open start later than now counts zero', [work('13:00')], 0, { status: 'running' });
check('nested, duplicate and out-of-order spans form one interval', [work('10:20', '10:30'), work('10:00', '11:00'), work('10:00', '11:00')], 60);
check('adjacent spans share no extra minute', [work('10:30', '11:00'), work('10:00', '10:30')], 60);
check('fractional minutes are retained', [{ started: '2026-01-15T10:00:00Z', ended: '2026-01-15T10:00:30Z' }], 0.5);
for (const [name, now] of [
  ['Date', new Date('2026-01-15T12:00:00Z')],
  ['number', Date.parse('2026-01-15T12:00:00Z')],
  ['string', '2026-01-15T12:00:00Z'],
]) {
  check(`now as ${name}`, [work('11:30')], 30, { status: 'running' }, now);
}
check('invalid now adds no open time', [work('11:30')], 0, { status: 'running' }, 'not a date');
check('closed attempts do not need a valid now', [work('10:00', '10:30')], 30, undefined, 'not a date');
for (const [name, attempts] of [['empty', []], ['null', null], ['undefined', undefined], ['not an array', {}]]) {
  check(`${name} attempts`, attempts, 0);
}
const frozen = Object.freeze([Object.freeze(work('10:20', '10:50')), Object.freeze(work('10:00', '10:30'))]);
check('caller attempts remain untouched, including their order', frozen, 50);

console.log(`part-clock: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
