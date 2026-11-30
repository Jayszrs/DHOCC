import test from 'node:test';
import assert from 'node:assert/strict';
import {captureOptions,measure} from '../frontend/assets/js/radio-noise.js';
test('radio microphone asks for suppression without gain boosting',()=>{assert.deepEqual(captureOptions('mic','usb'),{echoCancellation:false,noiseSuppression:true,autoGainControl:false,deviceId:{exact:'usb'}});assert.equal(captureOptions('line').noiseSuppression,false);assert.equal(captureOptions('raw').noiseSuppression,false);});
test('meter distinguishes silence and clipping',()=>{assert.equal(measure(new Float32Array(100)).db,-100);assert.equal(measure(Float32Array.of(1,0,0,0)).clipped,true);assert.equal(measure(Float32Array.of(.1,.1,.1)).clipped,false);});
