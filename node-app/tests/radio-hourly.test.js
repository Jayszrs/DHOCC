import test from 'node:test';
import assert from 'node:assert/strict';
import {nextHour,clipExtension} from '../frontend/assets/js/radio-hourly.js';
test('hour windows align to WIB hours',()=>{assert.equal(nextHour(Date.parse('2026-11-30T14:27:00+07:00')),Date.parse('2026-11-30T15:00:00+07:00'));assert.equal(nextHour(Date.parse('2026-11-30T15:00:00+07:00')),Date.parse('2026-11-30T16:00:00+07:00'));});
test('recorded MIME type maps to real audio extension',()=>{assert.equal(clipExtension('audio/webm;codecs=opus'),'webm');assert.equal(clipExtension('audio/ogg'),'ogg');assert.equal(clipExtension('audio/mp4'),'m4a');});
